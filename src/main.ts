import './styles.css';
import { AssetStore } from './assets';
import { GameEngine } from './engine';
import type { HudSnapshot } from './types';

export const APP_VERSION = '0.1.0-p0';

async function bootstrap(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    <canvas id="gameCanvas" class="game-canvas" aria-label="巨骨猎场游戏画布"></canvas>

    <header id="hud" class="hud hidden">
      <div class="hud-group">
        <div class="hud-pill" title="得分">
          <img src="./assets/icons/trophy.png" alt="" />
          <span class="hud-label">得分</span>
          <span id="score">0</span>
        </div>
        <div id="partsPill" class="hud-pill" title="零件进度">
          <img src="./assets/icons/gear.png" alt="" />
          <span class="hud-label">零件</span>
          <span id="parts">0/3</span>
        </div>
        <div class="hud-pill" title="巨兽护甲">
          <img src="./assets/icons/target.png" alt="" />
          <span class="hud-label">护甲</span>
          <span id="beastParts">3/3</span>
        </div>
      </div>

      <div class="hud-group">
        <div class="stamina-wrap" title="猎手体力">
          <span class="hud-label">体力</span>
          <div class="stamina-bar"><div id="staminaFill" class="stamina-fill"></div></div>
          <span id="stamina" style="font-size:12px;font-weight:800;">100</span>
        </div>
        <div id="timerPill" class="hud-pill" title="撤离倒计时">
          <img src="./assets/icons/warning.png" alt="" />
          <span id="timer">75.0s</span>
        </div>
        <button id="btnHudRestart" class="icon-btn" type="button" title="重开本局">
          <img src="./assets/icons/return.png" alt="重开" />
        </button>
      </div>
    </header>

    <div id="banner" class="banner hidden"></div>

    <div id="touchControls" class="touch-controls">
      <div id="joyBase" class="joy-base" aria-label="移动摇杆">
        <div id="joyKnob" class="joy-knob"></div>
      </div>
      <div class="touch-actions">
        <button id="btnDash" class="touch-btn dash" type="button">
          <img src="./assets/icons/fastForward.png" alt="" />
          <span>闪避</span>
        </button>
        <button id="btnFire" class="touch-btn fire" type="button">
          <img src="./assets/icons/target.png" alt="" />
          <span>射击</span>
        </button>
      </div>
    </div>

    <section id="titleOverlay" class="overlay">
      <div class="card">
        <div class="badge-row">
          <span class="badge"><img src="./assets/icons/target.png" alt="" />俯视狩猎撤离</span>
          <span class="ver-tag" id="versionTag">v${APP_VERSION}</span>
        </div>
        <div class="title-head">
          <div class="hero-art">
            <img src="./assets/sprites/struct/scifiStructure_04.png" alt="巨兽甲壳" />
          </div>
          <div>
            <h1>巨骨猎场</h1>
            <p class="subtitle">瞄准射击巨兽护甲部位，收集掉落零件，在倒计时结束前抵达运输点登机撤离。</p>
          </div>
        </div>
        <div class="loop-grid">
          <div class="loop-item">
            <img src="./assets/icons/target.png" alt="" />
            <strong>1. 破坏护甲</strong>
            <span>集火发光部位</span>
          </div>
          <div class="loop-item">
            <img src="./assets/icons/gear.png" alt="" />
            <strong>2. 拾取零件</strong>
            <span>凑齐 3 件达标</span>
          </div>
          <div class="loop-item">
            <img src="./assets/icons/exitRight.png" alt="" />
            <strong>3. 限时撤离</strong>
            <span>进绿圈完成登机</span>
          </div>
        </div>
        <div class="controls-note">
          <strong>操作：</strong>WASD / 方向键移动，鼠标瞄准左键或空格键射击，Shift / 右键翻滚闪避；手机端支持左下摇杆与右下射击/闪避按钮。体力归零或倒计时结束即任务失败。
        </div>
        <div class="btn-row">
          <button id="btnStart" class="btn btn-primary" type="button" disabled>
            <img src="./assets/icons/fastForward.png" alt="" />
            <span id="btnStartLabel">正在载入猎场资源...</span>
          </button>
        </div>
      </div>
    </section>

    <section id="resultOverlay" class="overlay hidden">
      <div class="card">
        <div class="badge-row">
          <span id="resultBadge" class="badge"><img src="./assets/icons/trophy.png" alt="" />撤离结算</span>
          <span class="ver-tag">v${APP_VERSION}</span>
        </div>
        <h2 id="resultTitle">撤离成功</h2>
        <p id="resultSub" class="subtitle"></p>
        <div class="stats-grid">
          <div class="stat-box">
            <span class="k">本局得分</span>
            <span id="resScore" class="v">0</span>
          </div>
          <div class="stat-box">
            <span class="k">收集零件</span>
            <span id="resParts" class="v">0/3</span>
          </div>
          <div class="stat-box">
            <span class="k">破坏部位</span>
            <span id="resBroken" class="v">0/3</span>
          </div>
          <div class="stat-box">
            <span class="k">剩余时间 / 体力</span>
            <span id="resRemain" class="v">0s / 0</span>
          </div>
        </div>
        <div class="btn-row">
          <button id="btnRestart" class="btn btn-primary" type="button">
            <img src="./assets/icons/return.png" alt="" />
            <span>再来一局</span>
          </button>
          <button id="btnTitle" class="btn btn-secondary" type="button">
            <img src="./assets/icons/exitRight.png" alt="" />
            <span>返回标题</span>
          </button>
        </div>
      </div>
    </section>
  `;

  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
  const hudEl = document.getElementById('hud') as HTMLElement;
  const bannerEl = document.getElementById('banner') as HTMLElement;
  const touchEl = document.getElementById('touchControls') as HTMLElement;
  const titleOverlay = document.getElementById('titleOverlay') as HTMLElement;
  const resultOverlay = document.getElementById('resultOverlay') as HTMLElement;

  const scoreEl = document.getElementById('score') as HTMLElement;
  const partsEl = document.getElementById('parts') as HTMLElement;
  const partsPill = document.getElementById('partsPill') as HTMLElement;
  const beastPartsEl = document.getElementById('beastParts') as HTMLElement;
  const staminaEl = document.getElementById('stamina') as HTMLElement;
  const staminaFill = document.getElementById('staminaFill') as HTMLElement;
  const timerEl = document.getElementById('timer') as HTMLElement;
  const timerPill = document.getElementById('timerPill') as HTMLElement;

  const resultTitle = document.getElementById('resultTitle') as HTMLElement;
  const resultSub = document.getElementById('resultSub') as HTMLElement;
  const resScore = document.getElementById('resScore') as HTMLElement;
  const resParts = document.getElementById('resParts') as HTMLElement;
  const resBroken = document.getElementById('resBroken') as HTMLElement;
  const resRemain = document.getElementById('resRemain') as HTMLElement;

  const btnStart = document.getElementById('btnStart') as HTMLButtonElement;
  const btnStartLabel = document.getElementById('btnStartLabel') as HTMLElement;
  const btnRestart = document.getElementById('btnRestart') as HTMLButtonElement;
  const btnTitle = document.getElementById('btnTitle') as HTMLButtonElement;
  const btnHudRestart = document.getElementById('btnHudRestart') as HTMLButtonElement;

  const assets = new AssetStore();

  let hasTouchUsed = false;
  const shouldShowTouch = (): boolean =>
    window.innerWidth <= 900 || hasTouchUsed || window.matchMedia('(pointer: coarse)').matches;
  window.addEventListener(
    'touchstart',
    () => {
      hasTouchUsed = true;
      touchEl.classList.toggle('active', engine.getPhase() === 'playing');
    },
    { passive: true }
  );

  const syncHud = (hud: HudSnapshot): void => {
    scoreEl.textContent = String(hud.score);
    partsEl.textContent = `${hud.partsCollected}/${hud.partsTarget}`;
    partsPill.classList.toggle('highlight', hud.extractReady);
    beastPartsEl.textContent = `${hud.partsTotal - hud.partsBroken}/${hud.partsTotal}`;

    const stamPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));
    staminaFill.style.width = `${stamPct}%`;
    staminaFill.classList.toggle('low', hud.stamina <= 30);
    staminaEl.textContent = String(hud.stamina);

    timerEl.textContent = `${hud.timeLeft.toFixed(1)}s`;
    timerPill.classList.toggle('danger', hud.timeLeft <= 15);

    if (hud.statusBanner && hud.phase === 'playing') {
      bannerEl.textContent = hud.statusBanner;
      bannerEl.classList.remove('hidden');
    } else {
      bannerEl.classList.add('hidden');
    }

    const inMatch = hud.phase === 'playing' || hud.phase === 'paused';
    hudEl.classList.toggle('hidden', !inMatch);
    touchEl.classList.toggle('active', hud.phase === 'playing' && shouldShowTouch());
    titleOverlay.classList.toggle('hidden', hud.phase !== 'title');

    const isResult = hud.phase === 'victory' || hud.phase === 'defeat';
    resultOverlay.classList.toggle('hidden', !isResult);
    if (isResult) {
      if (hud.phase === 'victory') {
        resultTitle.textContent = '撤离成功！';
        resultSub.textContent = `${hud.stageName} 狩猎完成，额外结算奖励 +${hud.stageBonus} 分。`;
      } else {
        resultTitle.textContent = hud.failReason === 'timeout' ? '任务失败 · 撤离超时' : '任务失败 · 体力耗尽';
        resultSub.textContent =
          hud.failReason === 'timeout'
            ? '未能在倒计时归零前登机撤离，请把握破甲与拾取节奏。'
            : '猎手体力耗尽倒地，利用掩体与翻滚闪避躲开巨兽冲锋。';
      }
      resScore.textContent = String(hud.score);
      resParts.textContent = `${hud.partsCollected}/${hud.partsTarget}`;
      resBroken.textContent = `${hud.partsBroken}/${hud.partsTotal}`;
      resRemain.textContent = `${hud.timeLeft.toFixed(1)}s / ${hud.stamina}`;
    }
  };

  const engine = new GameEngine(canvas, assets, syncHud);
  (window as unknown as { __BEAST_LODE__?: GameEngine }).__BEAST_LODE__ = engine;

  await assets.loadCoreBundle();
  btnStart.disabled = false;
  btnStartLabel.textContent = '开始狩猎';

  engine.startLoop();

  window.addEventListener('resize', () => {
    engine.resize();
    touchEl.classList.toggle('active', engine.getPhase() === 'playing' && shouldShowTouch());
  });

  btnStart.addEventListener('click', () => {
    void engine.startStage(0, false);
  });

  btnRestart.addEventListener('click', () => {
    engine.restartCurrentRun();
  });

  btnHudRestart.addEventListener('click', () => {
    engine.restartCurrentRun();
  });

  btnTitle.addEventListener('click', () => {
    engine.returnToTitle();
  });

  // Virtual Joystick (Pointer Events)
  const joyBase = document.getElementById('joyBase') as HTMLElement;
  const joyKnob = document.getElementById('joyKnob') as HTMLElement;
  let joyPointerId: number | null = null;
  const maxJoyDist = 36;

  const updateJoy = (clientX: number, clientY: number): void => {
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxJoyDist) {
      dx = (dx / d) * maxJoyDist;
      dy = (dy / d) * maxJoyDist;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    engine.setTouchMove(dx / maxJoyDist, dy / maxJoyDist);
  };

  joyBase.addEventListener('pointerdown', (e) => {
    joyPointerId = e.pointerId;
    joyBase.setPointerCapture(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  });

  joyBase.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    updateJoy(e.clientX, e.clientY);
  });

  const endJoy = (e: PointerEvent): void => {
    if (e.pointerId !== joyPointerId) return;
    joyPointerId = null;
    joyKnob.style.transform = 'translate(0px, 0px)';
    engine.setTouchMove(0, 0);
  };
  joyBase.addEventListener('pointerup', endJoy);
  joyBase.addEventListener('pointercancel', endJoy);

  // Touch Fire & Dash
  const btnFire = document.getElementById('btnFire') as HTMLButtonElement;
  const btnDash = document.getElementById('btnDash') as HTMLButtonElement;

  btnFire.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btnFire.setPointerCapture(e.pointerId);
    engine.setTouchFire(true);
  });
  btnFire.addEventListener('pointerup', () => engine.setTouchFire(false));
  btnFire.addEventListener('pointercancel', () => engine.setTouchFire(false));

  btnDash.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    engine.triggerDash();
  });
}

void bootstrap();
