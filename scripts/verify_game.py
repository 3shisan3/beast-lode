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
SCRATCH_DIR = Path(r"C:\Users\Administrator\.gemini\antigravity-cli\brain\312a4d57-5c73-4b08-9d7e-779ff78b70c3\scratch")


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def move_toward(page, target_x_key, target_y_key, get_state_fn, stop_fn, fire=False, max_steps=160):
    for step in range(max_steps):
        st = get_state_fn()
        if stop_fn(st):
            break
        dx = target_x_key(st) - st["playerX"]
        dy = target_y_key(st) - st["playerY"]
        keys_down = []
        if dx > 18:
            keys_down.append("KeyD")
        elif dx < -18:
            keys_down.append("KeyA")
        if dy > 18:
            keys_down.append("KeyS")
        elif dy < -18:
            keys_down.append("KeyW")
        if fire:
            keys_down.append("Space")
        for k in keys_down:
            page.keyboard.down(k)
        page.wait_for_timeout(70)
        for k in keys_down:
            page.keyboard.up(k)
    return get_state_fn()


def run_verify(mode="p0"):
    VERIFY_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    url = f"http://127.0.0.1:{port}/index.html"

    errors = []
    ext_requests = []
    report = {"mode": mode, "url": url, "checks": {}}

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
                    if not u.startswith(f"http://127.0.0.1:{port}/"):
                        ext_requests.append(u)

            page.on("console", on_console)
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.on("request", on_request)

            resp = page.goto(url, wait_until="networkidle")
            assert resp is not None and resp.status == 200, f"HTTP {resp.status if resp else None}"
            page.wait_for_selector("#btnStart:not([disabled])", timeout=10000)

            # Screenshot 1: Title screen
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_title_desktop.png"))
            report["checks"]["title_visible"] = page.locator("#titleOverlay").is_visible()

            # Start Game
            page.click("#btnStart")
            page.wait_for_timeout(400)
            get_state = lambda: page.evaluate("window.__BEAST_LODE__.getDebugSnapshot()")

            # If P1 onboarding modal is present, verify & dismiss it cleanly
            guide_close = page.locator("#btnGuideClose")
            if guide_close.count() > 0 and guide_close.is_visible():
                report["checks"]["first_run_guide_shown"] = True
                page.screenshot(path=str(SCRATCH_DIR / f"{mode}_guide_desktop.png"))
                guide_close.click()
                page.wait_for_timeout(300)

            st0 = get_state()
            assert st0["phase"] == "playing", f"Expected playing, got {st0}"

            # Continuous play: flank intact armor parts, collect dropped parts, then extract!
            shot_taken = False
            start_play = time.time()
            for cycle in range(260):
                st = get_state()
                if st["phase"] != "playing":
                    break
                if st["partsCollected"] >= st["partsTarget"]:
                    break

                plan = page.evaluate("""() => {
                    const e = window.__BEAST_LODE__;
                    const parts = e.loot ? e.loot.filter(l => l.kind === 'part') : [];
                    if (parts.length) {
                        return { kind: 'loot', x: parts[0].x, y: parts[0].y };
                    }
                    const intact = e.beast.parts.filter(p => !p.broken);
                    if (intact.length) {
                        const pt = intact[0];
                        // Position on the outer side of the target armor part away from beast center
                        const dx = pt.worldX - e.beast.x;
                        const dy = pt.worldY - e.beast.y;
                        const len = Math.hypot(dx, dy) || 1;
                        return {
                            kind: 'flank',
                            x: Math.max(100, Math.min(1340, pt.worldX + (dx / len) * 190)),
                            y: Math.max(100, Math.min(920, pt.worldY + (dy / len) * 190)),
                        };
                    }
                    return { kind: 'extract', x: e.stage.extractZone.x, y: e.stage.extractZone.y };
                }""")
                tx, ty = plan["x"], plan["y"]
                fire_now = True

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
                if fire_now:
                    keys_down.append("Space")
                if cycle % 16 == 0:
                    page.keyboard.press("ShiftLeft")
                for k in keys_down:
                    page.keyboard.down(k)
                page.wait_for_timeout(85)
                for k in keys_down:
                    page.keyboard.up(k)

                if not shot_taken and st["score"] > 100:
                    page.screenshot(path=str(SCRATCH_DIR / f"{mode}_gameplay_desktop.png"))
                    shot_taken = True

            st_after_hunt = get_state()
            report["checks"]["hunt_score"] = st_after_hunt["score"]
            report["checks"]["parts_broken"] = st_after_hunt["partsBroken"]
            report["checks"]["parts_collected"] = st_after_hunt["partsCollected"]
            assert st_after_hunt["score"] > 0, "Score did not increase"

            # Move to extraction zone and hold until victory!
            if st_after_hunt["phase"] == "playing" and st_after_hunt["partsCollected"] >= st_after_hunt["partsTarget"]:
                for _ in range(140):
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

            st_win = get_state()
            report["checks"]["victory_phase"] = st_win["phase"]
            report["checks"]["victory_score"] = st_win["score"]
            report["checks"]["play_seconds"] = round(time.time() - start_play, 1)
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_victory_desktop.png"))
            assert st_win["phase"] == "victory", f"Expected victory, got {st_win}"

            # Test one-click restart from victory screen -> verify clean zero reset!
            page.click("#btnRestart")
            page.wait_for_timeout(350)
            st_re = get_state()
            report["checks"]["restart_from_victory"] = {
                "phase": st_re["phase"],
                "score": st_re["score"],
                "partsCollected": st_re["partsCollected"],
                "stamina": st_re["stamina"],
            }
            assert st_re["phase"] == "playing" and st_re["score"] == 0 and st_re["partsCollected"] == 0 and st_re["stamina"] == 100

            # Test Pause / Resume / Mute / Visibility Auto-Pause (if P1 buttons exist)
            if page.locator("#btnPause").count() > 0:
                page.click("#btnPause")
                page.wait_for_timeout(200)
                assert get_state()["phase"] == "paused", "Pause button failed"
                page.screenshot(path=str(SCRATCH_DIR / f"{mode}_pause_desktop.png"))
                page.click("#btnResume")
                page.wait_for_timeout(200)
                assert get_state()["phase"] == "playing", "Resume button failed"

                # Test Mute toggle
                btn_mute = page.locator("#btnMute")
                before_aria = btn_mute.get_attribute("aria-pressed")
                btn_mute.click()
                page.wait_for_timeout(150)
                after_aria = btn_mute.get_attribute("aria-pressed")
                assert before_aria != after_aria, "Mute toggle did not change state"
                btn_mute.click()

                # Test visibilitychange auto-pause
                page.evaluate("""() => {
                    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
                    document.dispatchEvent(new Event('visibilitychange'));
                }""")
                page.wait_for_timeout(200)
                assert get_state()["phase"] == "paused", "Visibility auto-pause failed"
                page.evaluate("""() => {
                    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
                }""")
                page.click("#btnResume")
                page.wait_for_timeout(150)
                report["checks"]["pause_mute_visibility"] = "PASS"

            # Test Defeat (stamina depletion by running directly into beast) -> Restart clean zero
            for _ in range(95):
                st = get_state()
                if st["phase"] != "playing":
                    break
                dx = st["beastX"] - st["playerX"]
                dy = st["beastY"] - st["playerY"]
                keys_down = []
                if dx > 8:
                    keys_down.append("KeyD")
                elif dx < -8:
                    keys_down.append("KeyA")
                if dy > 8:
                    keys_down.append("KeyS")
                elif dy < -8:
                    keys_down.append("KeyW")
                for k in keys_down:
                    page.keyboard.down(k)
                page.wait_for_timeout(110)
                for k in keys_down:
                    page.keyboard.up(k)

            st_defeat = get_state()
            report["checks"]["defeat_phase"] = st_defeat["phase"]
            report["checks"]["defeat_stamina"] = st_defeat["stamina"]
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_defeat_desktop.png"))
            assert st_defeat["phase"] == "defeat", f"Expected defeat, got {st_defeat}"

            page.click("#btnRestart")
            page.wait_for_timeout(300)
            st_re2 = get_state()
            assert st_re2["phase"] == "playing" and st_re2["score"] == 0 and st_re2["stamina"] == 100
            report["checks"]["restart_from_defeat"] = "PASS"

            # Test Persistence & 4 Stages on reload (P1)
            if mode == "p1":
                best_before = page.evaluate("localStorage.getItem('beast_lode_best_v1')")
                page.reload(wait_until="networkidle")
                page.wait_for_selector("#btnStart:not([disabled])", timeout=10000)
                best_after = page.evaluate("localStorage.getItem('beast_lode_best_v1')")
                assert best_before is not None and int(best_before) > 0 and best_before == best_after, f"Best score did not persist: {best_before} vs {best_after}"
                report["checks"]["best_score_persisted"] = int(best_after)

                # Verify 4 stages selectable and launch Stage 4 (Frostsalt Sanctum) to test lazy biome bundle & 6 parts + 3 escorts!
                stage_btns = page.locator(".stage-btn")
                assert stage_btns.count() == 4, f"Expected 4 stages, got {stage_btns.count()}"
                report["checks"]["stages_count"] = stage_btns.count()
                stage_btns.nth(3).click()
                page.wait_for_timeout(150)
                page.click("#btnStart")
                page.wait_for_timeout(450)
                st4 = get_state()
                assert st4["phase"] == "playing" and st4["partsTarget"] == 6, f"Stage 4 did not launch properly: {st4}"
                page.screenshot(path=str(SCRATCH_DIR / f"{mode}_stage4_desktop.png"))
                report["checks"]["stage4_loaded"] = {"partsTarget": st4["partsTarget"], "phase": st4["phase"]}

            # Mobile 390x844 Touch & Overflow Verification
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(450)
            if page.locator("#titleOverlay").is_visible():
                page.click("#btnStart")
                page.wait_for_timeout(300)
            sw = page.evaluate("document.documentElement.scrollWidth")
            iw = page.evaluate("window.innerWidth")
            touch_vis = page.locator("#touchControls").is_visible()
            # Tap fire & dash buttons on touch screen
            fire_box = page.locator("#btnFire").bounding_box()
            dash_box = page.locator("#btnDash").bounding_box()
            assert fire_box and dash_box, "Touch buttons missing bounding box"
            page.touchscreen.tap(fire_box["x"] + fire_box["width"] / 2, fire_box["y"] + fire_box["height"] / 2)
            page.wait_for_timeout(150)
            page.touchscreen.tap(dash_box["x"] + dash_box["width"] / 2, dash_box["y"] + dash_box["height"] / 2)
            page.wait_for_timeout(200)
            page.screenshot(path=str(SCRATCH_DIR / f"{mode}_mobile_390.png"))

            report["checks"]["mobile_390_overflow"] = {"scrollWidth": sw, "innerWidth": iw, "pass": sw <= iw + 1}
            report["checks"]["mobile_touch_visible"] = touch_vis
            assert sw <= iw + 1, f"Mobile horizontal overflow: {sw} > {iw}"
            assert touch_vis, "Touch controls not visible on 390x844"

            browser.close()
    finally:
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
    m = sys.argv[1] if len(sys.argv) > 1 else "p0"
    run_verify(m)
