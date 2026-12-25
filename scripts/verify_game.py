# -*- coding: utf-8 -*-
import json
import math
import os
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
VERIFY_DIR = ROOT / "verify"
SCRATCH_DIR = Path(
    r"C:\Users\Administrator\.gemini\antigravity-cli\brain\9cc57b9a-2738-4f23-9f2c-ecbaf8a37178\scratch"
)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def get_next_target(page):
    return page.evaluate(
        """() => {
        const e = window.__BEAST_LODE__;
        const parts = e.loot ? e.loot.filter(l => l.kind === 'part') : [];
        if (parts.length) {
            return { kind: 'loot', x: parts[0].x, y: parts[0].y };
        }
        const intact = e.beast.parts.filter(p => !p.broken);
        if (intact.length) {
            const pt = intact[0];
            const dx = pt.worldX - e.beast.x;
            const dy = pt.worldY - e.beast.y;
            const len = Math.hypot(dx, dy) || 1;
            const ww = e.stage.worldWidth;
            const wh = e.stage.worldHeight;
            return {
                kind: 'flank',
                x: Math.max(96, Math.min(ww - 96, pt.worldX + (dx / len) * 185)),
                y: Math.max(96, Math.min(wh - 96, pt.worldY + (dy / len) * 185)),
            };
        }
        return { kind: 'extract', x: e.stage.extractZone.x, y: e.stage.extractZone.y };
    }"""
    )


def play_keyboard_match(page, shot_path=None, max_hunt_cycles=260):
    get_state = lambda: page.evaluate("window.__BEAST_LODE__.getDebugSnapshot()")
    shot_taken = False
    start_play = time.time()

    for cycle in range(max_hunt_cycles):
        st = get_state()
        if st["phase"] != "playing":
            break
        if st["partsCollected"] >= st["partsTarget"]:
            break

        plan = get_next_target(page)
        tx, ty = plan["x"], plan["y"]
        dx = tx - st["playerX"]
        dy = ty - st["playerY"]
        keys_down = []
        if dx > 16:
            keys_down.append("KeyD")
        elif dx < -16:
            keys_down.append("KeyA")
        if dy > 16:
            keys_down.append("KeyS")
        elif dy < -16:
            keys_down.append("KeyW")
        keys_down.append("Space")
        if cycle % 16 == 0:
            page.keyboard.press("ShiftLeft")
        for k in keys_down:
            page.keyboard.down(k)
        page.wait_for_timeout(85)
        for k in keys_down:
            page.keyboard.up(k)

        if shot_path and not shot_taken and st["score"] > 120:
            page.screenshot(path=str(shot_path))
            shot_taken = True

    st_after_hunt = get_state()
    if st_after_hunt["phase"] == "playing" and st_after_hunt["partsCollected"] >= st_after_hunt["partsTarget"]:
        for _ in range(150):
            st = get_state()
            if st["phase"] != "playing":
                break
            dx = st["extractX"] - st["playerX"]
            dy = st["extractY"] - st["playerY"]
            keys_down = []
            if dx > 14:
                keys_down.append("KeyD")
            elif dx < -14:
                keys_down.append("KeyA")
            if dy > 14:
                keys_down.append("KeyS")
            elif dy < -14:
                keys_down.append("KeyW")
            keys_down.append("Space")
            for k in keys_down:
                page.keyboard.down(k)
            page.wait_for_timeout(90)
            for k in keys_down:
                page.keyboard.up(k)

    st_end = get_state()
    return st_after_hunt, st_end, round(time.time() - start_play, 1)


def dispatch_touch_joy(page, nx, ny, action="move"):
    page.evaluate(
        """([nx, ny, action]) => {
        const joy = document.getElementById('joyBase');
        const r = joy.getBoundingClientRect();
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const dist = Math.max(24, r.width * 0.34);
        const clientX = cx + nx * dist;
        const clientY = cy + ny * dist;
        const type = action === 'down' ? 'pointerdown' : action === 'up' ? 'pointerup' : 'pointermove';
        joy.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch',
            clientX, clientY, isPrimary: true
        }));
    }""",
        [nx, ny, action],
    )


def dispatch_touch_fire(page, action="down", drag_dx=0.0, drag_dy=0.0):
    page.evaluate(
        """([action, dx, dy]) => {
        const btn = document.getElementById('btnFire');
        const r = btn.getBoundingClientRect();
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        const type = action === 'down' ? 'pointerdown' : action === 'up' ? 'pointerup' : 'pointermove';
        btn.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerId: 22, pointerType: 'touch',
            clientX: cx + dx, clientY: cy + dy, isPrimary: false
        }));
    }""",
        [action, drag_dx, drag_dy],
    )


def dispatch_touch_dash(page):
    page.evaluate(
        """() => {
        const btn = document.getElementById('btnDash');
        const r = btn.getBoundingClientRect();
        btn.dispatchEvent(new PointerEvent('pointerdown', {
            bubbles: true, cancelable: true, pointerId: 33, pointerType: 'touch',
            clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5, isPrimary: false
        }));
    }"""
    )


def play_touch_full_match(page, shot_mid=None, shot_end=None, max_cycles=260):
    get_state = lambda: page.evaluate("window.__BEAST_LODE__.getDebugSnapshot()")
    mid_shot_done = False

    # Engage joystick + dual-mode fire button via PointerEvent
    dispatch_touch_joy(page, 0.0, 0.0, "down")
    dispatch_touch_fire(page, "down", 0.0, 0.0)

    try:
        for cycle in range(max_cycles):
            st = get_state()
            if st["phase"] != "playing":
                break
            if st["partsCollected"] >= st["partsTarget"]:
                tx, ty = st["extractX"], st["extractY"]
            else:
                plan = get_next_target(page)
                tx, ty = plan["x"], plan["y"]

            dx = tx - st["playerX"]
            dy = ty - st["playerY"]
            d = math.hypot(dx, dy)
            if d > 12:
                dispatch_touch_joy(page, dx / d, dy / d, "move")
            else:
                dispatch_touch_joy(page, 0.0, 0.0, "move")

            # Exercise manual drag-aim briefly on cycle 6 then back to auto-lock
            if cycle == 6:
                dispatch_touch_fire(page, "move", 22.0, -6.0)
            elif cycle == 9:
                dispatch_touch_fire(page, "move", 0.0, 0.0)

            if cycle % 18 == 0:
                dispatch_touch_dash(page)

            page.wait_for_timeout(90)

            if shot_mid and not mid_shot_done and (st["score"] > 150 or cycle == 30):
                page.screenshot(path=str(shot_mid))
                mid_shot_done = True
    finally:
        dispatch_touch_joy(page, 0.0, 0.0, "up")
        dispatch_touch_fire(page, "up", 0.0, 0.0)

    st_final = get_state()
    if shot_end:
        page.wait_for_timeout(220)
        page.screenshot(path=str(shot_end))
    return st_final


def run_verify(mode="p2", target_url=None):
    VERIFY_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

    srv = None
    port = None
    if target_url:
        url = target_url
    else:
        srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        url = f"http://127.0.0.1:{port}/index.html"

    errors = []
    ext_requests = []
    report = {"mode": mode, "url": url, "checks": {}}

    allowed_prefix = (
        f"http://127.0.0.1:{port}/" if port else "https://3shisan3.github.io/beast-lode/"
    )

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 900}, has_touch=True)
            page = context.new_page()

            def on_console(m):
                if m.type == "error":
                    errors.append(f"console: {m.text}")

            def on_request(req):
                u = req.url
                if u.startswith("http://") or u.startswith("https://"):
                    if not u.startswith(allowed_prefix):
                        ext_requests.append(u)

            page.on("console", on_console)
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.on("request", on_request)

            resp = page.goto(url, wait_until="networkidle")
            assert resp is not None and resp.status == 200, f"HTTP {resp.status if resp else None}"
            page.wait_for_selector("#btnStart:not([disabled])", timeout=15000)

            version_text = page.locator("#versionTag").inner_text()
            report["checks"]["visible_version"] = version_text
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_title_desktop.png"))
            report["checks"]["title_visible"] = page.locator("#titleOverlay").is_visible()

            # Start Game -> first-run 15s guide modal
            page.click("#btnStart")
            page.wait_for_timeout(400)
            get_state = lambda: page.evaluate("window.__BEAST_LODE__.getDebugSnapshot()")

            guide_close = page.locator("#btnGuideClose")
            if guide_close.count() > 0 and guide_close.is_visible():
                report["checks"]["first_run_guide_shown"] = True
                page.screenshot(path=str(SCRATCH_DIR / f"{mode}_guide_desktop.png"))
                guide_close.click()
                page.wait_for_timeout(250)

            st0 = get_state()
            assert st0["phase"] == "playing", f"Expected playing, got {st0}"

            # Check live dismissible guide pill (P2 #3)
            live_guide_visible = page.locator("#liveGuide").is_visible()
            report["checks"]["live_guide_visible"] = live_guide_visible
            assert live_guide_visible, "Live contextual guide pill should be visible on first play"

            # Play a full desktop match to victory & capture mid-gameplay screenshot
            st_hunt, st_win, play_sec = play_keyboard_match(
                page, shot_path=SCRATCH_DIR / f"{mode}_gameplay_desktop.png"
            )
            report["checks"]["desktop_hunt"] = {
                "score": st_hunt["score"],
                "partsBroken": st_hunt["partsBroken"],
                "partsCollected": st_hunt["partsCollected"],
                "victoryPhase": st_win["phase"],
                "victoryScore": st_win["score"],
                "playSeconds": play_sec,
                "perf": st_win["perf"],
            }
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_victory_desktop.png"))
            assert st_win["phase"] == "victory", f"Desktop match did not win: {st_win}"
            assert st_win["perf"]["fps"] >= 30.0, f"FPS below 30 budget: {st_win['perf']}"

            # Test restart -> dismiss live guide -> verify it stays dismissed
            page.click("#btnRestart")
            page.wait_for_timeout(250)
            assert page.locator("#liveGuide").is_visible()
            page.click("#btnLiveGuideClose")
            page.wait_for_timeout(150)
            assert not page.locator("#liveGuide").is_visible(), "Live guide did not dismiss"
            report["checks"]["live_guide_dismissed"] = True

            # P2 #5 Hardening: rapid clicks, rapid restarts, pause/blur/visibility, mouse+keyboard mix
            for _ in range(5):
                page.click("#btnHudRestart")
                page.wait_for_timeout(60)
            st_rapid = get_state()
            assert st_rapid["phase"] == "playing" and st_rapid["score"] == 0 and st_rapid["stamina"] == 100

            # Mouse aim + fire + keyboard move simultaneously
            page.mouse.move(760, 420)
            page.mouse.down(button="left")
            page.keyboard.down("KeyD")
            page.wait_for_timeout(180)
            aim_mouse = get_state()["aimMode"]
            page.keyboard.press("Space")
            page.wait_for_timeout(120)
            aim_auto = get_state()["aimMode"]
            page.keyboard.up("KeyD")
            page.mouse.up(button="left")
            assert aim_mouse == "mouse" and aim_auto == "auto", f"Aim mode switch failed: {aim_mouse} -> {aim_auto}"

            # Visibilitychange + blur auto-pause & clean resume
            page.evaluate(
                """() => {
                Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
                document.dispatchEvent(new Event('visibilitychange'));
            }"""
            )
            page.wait_for_timeout(180)
            assert get_state()["phase"] == "paused", "Visibility auto-pause failed"
            page.evaluate("() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })")
            page.click("#btnResume")
            page.wait_for_timeout(180)
            assert get_state()["phase"] == "playing", "Resume failed"

            # Pause -> open guide -> press Escape -> closes guide without overlapping overlays
            page.click("#btnPause")
            page.wait_for_timeout(150)
            page.click("#btnPauseGuide")
            page.wait_for_timeout(150)
            assert page.locator("#guideOverlay").is_visible() and not page.locator("#pauseOverlay").is_visible()
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            assert not page.locator("#guideOverlay").is_visible() and page.locator("#pauseOverlay").is_visible()

            # Mute toggle check
            btn_mute = page.locator("#btnPauseMute")
            before_txt = btn_mute.inner_text()
            btn_mute.click()
            page.wait_for_timeout(120)
            assert btn_mute.inner_text() != before_txt
            btn_mute.click()
            page.click("#btnPauseTitle")
            page.wait_for_timeout(200)
            assert get_state()["phase"] == "title"
            report["checks"]["edge_hardening"] = "PASS"

            # Re-enable live hints for mobile check & verify 4 stages selectable
            stage_btns = page.locator(".stage-btn")
            assert stage_btns.count() == 4
            stage_btns.nth(0).click()
            page.wait_for_timeout(120)

            # Mobile Portrait 390x844: verify zero overflow + play FULL MATCH via touch controls!
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(350)
            sw_title_p = page.evaluate("document.documentElement.scrollWidth")
            iw_title_p = page.evaluate("window.innerWidth")
            assert sw_title_p <= iw_title_p + 1, f"Portrait title overflow: {sw_title_p} > {iw_title_p}"
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_title_390x844.png"))

            page.click("#btnStart")
            page.wait_for_timeout(350)
            sw_play_p = page.evaluate("document.documentElement.scrollWidth")
            iw_play_p = page.evaluate("window.innerWidth")
            assert sw_play_p <= iw_play_p + 1, f"Portrait gameplay overflow: {sw_play_p} > {iw_play_p}"
            assert page.locator("#touchControls").is_visible(), "Touch controls hidden on 390x844"

            st_portrait = play_touch_full_match(
                page,
                shot_mid=SCRATCH_DIR / f"{mode}_play_390x844.png",
                shot_end=SCRATCH_DIR / f"{mode}_win_390x844.png",
            )
            report["checks"]["mobile_390x844"] = {
                "scrollWidth": sw_play_p,
                "innerWidth": iw_play_p,
                "overflowPass": sw_play_p <= iw_play_p + 1,
                "phase": st_portrait["phase"],
                "score": st_portrait["score"],
                "partsCollected": st_portrait["partsCollected"],
                "viewScale": st_portrait["viewScale"],
                "perf": st_portrait["perf"],
            }
            assert st_portrait["phase"] == "victory", f"390x844 touch match failed to win: {st_portrait}"
            assert st_portrait["perf"]["fps"] >= 30.0, f"390x844 FPS below 30: {st_portrait['perf']}"

            # Return to title and switch to Mobile Landscape 844x390!
            page.click("#btnTitle")
            page.wait_for_timeout(250)
            page.set_viewport_size({"width": 844, "height": 390})
            page.wait_for_timeout(350)
            sw_title_l = page.evaluate("document.documentElement.scrollWidth")
            iw_title_l = page.evaluate("window.innerWidth")
            assert sw_title_l <= iw_title_l + 1, f"Landscape title overflow: {sw_title_l} > {iw_title_l}"
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_title_844x390.png"))

            # Verify #btnStart is directly inside landscape viewport (no painful scrolling needed)
            start_box = page.locator("#btnStart").bounding_box()
            assert start_box and start_box["y"] + start_box["height"] <= 390, f"Landscape start btn clipped: {start_box}"

            page.click("#btnStart")
            page.wait_for_timeout(350)
            sw_play_l = page.evaluate("document.documentElement.scrollWidth")
            iw_play_l = page.evaluate("window.innerWidth")
            assert sw_play_l <= iw_play_l + 1, f"Landscape gameplay overflow: {sw_play_l} > {iw_play_l}"
            assert page.locator("#touchControls").is_visible(), "Touch controls hidden on 844x390"

            st_landscape = play_touch_full_match(
                page,
                shot_mid=SCRATCH_DIR / f"{mode}_play_844x390.png",
                shot_end=SCRATCH_DIR / f"{mode}_win_844x390.png",
            )
            report["checks"]["mobile_844x390"] = {
                "scrollWidth": sw_play_l,
                "innerWidth": iw_play_l,
                "overflowPass": sw_play_l <= iw_play_l + 1,
                "phase": st_landscape["phase"],
                "score": st_landscape["score"],
                "partsCollected": st_landscape["partsCollected"],
                "viewScale": st_landscape["viewScale"],
                "perf": st_landscape["perf"],
            }
            assert st_landscape["phase"] == "victory", f"844x390 touch match failed to win: {st_landscape}"
            assert st_landscape["perf"]["fps"] >= 30.0, f"844x390 FPS below 30: {st_landscape['perf']}"

            # Verify persistence across reload
            best_before = page.evaluate("localStorage.getItem('beast_lode_best_v1')")
            page.reload(wait_until="networkidle")
            page.wait_for_selector("#btnStart:not([disabled])", timeout=15000)
            best_after = page.evaluate("localStorage.getItem('beast_lode_best_v1')")
            assert best_before and int(best_before) > 0 and best_before == best_after
            report["checks"]["best_score_persisted"] = int(best_after)

            browser.close()
    finally:
        if srv is not None:
            srv.shutdown()

    report["console_errors"] = errors
    report["external_requests"] = ext_requests
    report["passed"] = len(errors) == 0 and len(ext_requests) == 0

    out_path = VERIFY_DIR / f"{mode}-verify.json"
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    assert len(errors) == 0, f"Console/Page errors: {errors}"
    assert len(ext_requests) == 0, f"External requests detected: {ext_requests}"


if __name__ == "__main__":
    m = sys.argv[1] if len(sys.argv) > 1 else "p2"
    u = sys.argv[2] if len(sys.argv) > 2 else None
    run_verify(m, u)
