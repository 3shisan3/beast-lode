import './styles.css';
import { AssetStore } from './assets';
import { SfxBank } from './audio';
import { GameEngine } from './engine';
import { STAGES } from './stages';
import {
  loadProgress,
  markGuideSeen,
  saveBestScore,
  saveStageClear,
  setLiveHintsDismissed,
} from './storage';
import type { HudSnapshot } from './types';

export const APP_VERSION = '0.3.0-p2';

async function bootstrap(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  let progress = loadProgress();
  let selectedStage = 0;
  let lastSavedPhase = 'title';
  let guideOpen = false;
  let guideReturnToPlaying = false;
  let stageBusy = false;
  let lastScoreRendered = 0;
  let scorePopTimer = 0;

  const sfx = new SfxBank();

  root.innerHTML = `
    <canvas id="gameCanvas" class="game-canvas" aria-label="巨骨猎场游戏画布"></canvas>

    <header id="hud" class="hud hidden">
      <div class="hud-group">
        <div class="hud-pill stage-pill" title="当前猎区">
          <span id="hudStage">第一猎区</span>
        </div>
        <div id="scorePill" class="hud-pill" title="本局得分">
          <img src="./assets/icons/trophy.png" alt="" />
          <span class="hud-label">得分</span>
          <span id="score">0</span>
        </div>
        <div id="comboPill" class="hud-pill combo-pill hidden" title="连续命中倍率">
          <img src="./assets/icons/medal1.png" alt="" />
          <span id="comboText">x1.0</span>
        </div>
        <div class="hud-pill" title="历史最高分">
          <img src="./assets/icons/star.png" alt="" />
          <span class="hud-label">最高</span>
          <span id="bestScore">${progress.bestScore}</span>
        </div>
        <div id="partsPill" class="hud-pill" title="零件进度">
          <img src="./assets/icons/gear.png" alt="" />
          <span class="hud-label">零件</span>
          <span id="parts">0/3</span>
        </div>
        <div class="hud-pill" title="巨兽剩余护甲">
          <img src="./assets/icons/target.png" alt="" />
          <span class="hud-label">护甲</span>
          <span id="beastParts">3/3</span>
        </div>
      </div>

      <div class="hud-group">
        <div class="stamina-wrap" title="猎手体力">
          <img src="./assets/icons/power.png" alt="" />
          <span class="hud-label">体力</span>
          <div class="stamina-bar"><div id="staminaFill" class="stamina-fill"></div></div>
          <span id="stamina" class="stamina-val">100</span>
        </div>
        <div id="timerPill" class="hud-pill" title="撤离倒计时">
          <img src="./assets/icons/warning.png" alt="" />
          <span id="timer">75.0s</span>
        </div>
        <button id="btnPause" class="icon-btn" type="button" title="暂停 / 继续 (P)" aria-label="暂停">
          <img src="./assets/icons/pause.png" alt="暂停" />
        </button>
        <button id="btnMute" class="icon-btn" type="button" title="静音开关 (M)" aria-label="静音" aria-pressed="${sfx.isMuted() ? 'true' : 'false'}">
          <img id="muteIcon" src="./assets/icons/${sfx.isMuted() ? 'audioOff' : 'audioOn'}.png" alt="音效" />
        </button>
        <button id="btnHudRestart" class="icon-btn" type="button" title="重开本关 (R)" aria-label="重开">
          <img src="./assets/icons/return.png" alt="重开" />
        </button>
      </div>
    </header>

    <div id="banner" class="banner hidden"></div>

    <div id="liveGuide" class="live-guide hidden" role="status" aria-live="polite">
      <img id="liveGuideIcon" class="guide-icon" src="./assets/icons/target.png" alt="" />
      <span id="liveGuideText" class="live-guide-text"></span>
      <button id="btnLiveGuideClose" class="live-guide-close" type="button" title="关闭实时提示" aria-label="关闭提示">
        <img src="./assets/icons/cross.png" alt="关闭" />
      </button>
    </div>

    <div id="touchControls" class="touch-controls">
      <div id="joyBase" class="joy-base" aria-label="移动摇杆">
        <div id="joyKnob" class="joy-knob"></div>
      </div>
      <div class="touch-actions">
        <button id="btnDash" class="touch-btn dash" type="button" aria-label="翻滚闪避">
          <span id="dashRing" class="dash-ring"></span>
          <img src="./assets/icons/fastForward.png" alt="" />
          <span>闪避</span>
        </button>
        <button id="btnFire" class="touch-btn fire" type="button" aria-label="按住锁定射击或拖动瞄准">
          <span id="fireAimDot" class="fire-aim-dot"></span>
          <img src="./assets/icons/target.png" alt="" />
          <span id="fireLabel">射击</span>
        </button>
      </div>
    </div>

    <section id="titleOverlay" class="overlay">
      <div class="card">
        <div class="badge-row">
          <span class="badge"><img src="./assets/icons/target.png" alt="" />俯视狩猎撤离 · 4 猎区</span>
          <span class="ver-tag" id="versionTag">v${APP_VERSION}</span>
        </div>
        <div class="title-head">
          <div class="hero-art">
            <img src="./assets/sprites/struct/scifiStructure_04.png" alt="巨兽甲壳" />
          </div>
          <div>
            <h1>巨骨猎场</h1>
            <p class="subtitle">绕侧击碎巨兽护甲部位，收集掉落零件，在倒计时结束前抵达绿色运输点登机撤离。</p>
          </div>
        </div>

        <div class="best-strip">
          <span>历史最高狩猎得分</span>
          <strong id="titleBestScore">${progress.bestScore}</strong>
        </div>

        <div id="stageGrid" class="stage-grid" role="group" aria-label="选择猎区"></div>

        <div class="controls-note">
          <strong>操作：</strong>WASD/方向键移动，鼠标瞄准左键或空格键锁射，Shift/右键闪避，P 暂停，M 静音；触屏支持左下摇杆 + 右下按住锁射（滑动可手动瞄准）与闪避键。
        </div>

        <div class="btn-row">
          <button id="btnStart" class="btn btn-primary" type="button" disabled>
            <img src="./assets/icons/fastForward.png" alt="" />
            <span id="btnStartLabel">正在载入猎场资源...</span>
          </button>
          <button id="btnTitleGuide" class="btn btn-secondary" type="button" style="flex:0 1 auto;">
            <img src="./assets/icons/information.png" alt="" />
            <span>玩法指引</span>
          </button>
          <button id="btnTitleMute" class="btn btn-secondary" type="button" style="flex:0 1 auto;" aria-pressed="${sfx.isMuted() ? 'true' : 'false'}">
            <img id="titleMuteIcon" src="./assets/icons/${sfx.isMuted() ? 'audioOff' : 'audioOn'}.png" alt="" />
            <span id="titleMuteText">${sfx.isMuted() ? '已静音' : '音效开'}</span>
          </button>
        </div>
      </div>
    </section>

    <section id="guideOverlay" class="overlay hidden">
      <div class="card">
        <div class="badge-row">
          <span class="badge"><img src="./assets/icons/information.png" alt="" />15 秒狩猎简报</span>
          <span class="ver-tag">核心三步 · 可随时关闭</span>
        </div>
        <h2>如何在巨骨猎场成功撤离？</h2>
        <p class="subtitle">绕侧集火金色发光护甲叠连击倍率，诱使巨兽撞岩触发硬直加分！</p>
        <div class="loop-grid">
          <div class="loop-item">
            <img src="./assets/sprites/struct/scifiStructure_15.png" alt="护甲部位" />
            <strong>1. 击碎发光护甲</strong>
            <span>绕侧锁定巨兽金色护甲部位集火破甲</span>
          </div>
          <div class="loop-item">
            <img src="./assets/sprites/env/scifiEnvironment_08.png" alt="巨兽零件" />
            <strong>2. 拾取掉落零件</strong>
            <span>靠近自动吸附金色零件，顺手捡绿色体力</span>
          </div>
          <div class="loop-item">
            <img src="./assets/sprites/struct/scifiStructure_12.png" alt="撤离运输点" />
            <strong>3. 进绿圈登机</strong>
            <span>零件达标后沿绿色箭头冲进运输圈撤离</span>
          </div>
        </div>
        <div class="controls-note">
          <strong>失利条件：</strong>体力归零或倒计时归零即失败。<br />
          <strong>触屏与键鼠技巧：</strong>按住<strong>射击键</strong>自动锁射，在射击键上滑动可手动精准瞄准；按 <strong>Shift / 闪避键</strong> 穿越红区，诱巨兽撞岩晕眩！
        </div>
        <div class="btn-row">
          <button id="btnGuideClose" class="btn btn-primary" type="button">
            <img src="./assets/icons/checkmark.png" alt="" />
            <span>明白，开始行动</span>
          </button>
          <button id="btnToggleHints" class="btn btn-secondary" type="button" style="flex:0 1 auto;">
            <img src="./assets/icons/wrench.png" alt="" />
            <span id="toggleHintsText">${progress.liveHintsDismissed ? '开启局内提示' : '关闭局内提示'}</span>
          </button>
        </div>
      </div>
    </section>

    <section id="pauseOverlay" class="overlay hidden">
      <div class="card">
        <div class="badge-row">
          <span class="badge"><img src="./assets/icons/pause.png" alt="" />对局已暂停</span>
          <span class="ver-tag" id="pauseStageTag">第一猎区</span>
        </div>
        <h2>狩猎暂歇</h2>
        <p class="subtitle">切出标签页或失焦时会自动暂停保护猎手体力。</p>
        <div class="stats-grid">
          <div class="stat-box">
            <span class="k">当前得分</span>
            <span id="pauseScore" class="v">0</span>
          </div>
          <div class="stat-box">
            <span class="k">零件进度</span>
            <span id="pauseParts" class="v">0/3</span>
          </div>
        </div>
        <div class="btn-row">
          <button id="btnResume" class="btn btn-primary" type="button">
            <img src="./assets/icons/fastForward.png" alt="" />
            <span>继续狩猎</span>
          </button>
          <button id="btnPauseRestart" class="btn btn-secondary" type="button">
            <img src="./assets/icons/return.png" alt="" />
            <span>重开本关</span>
          </button>
        </div>
        <div class="btn-row" style="margin-top:8px;">
          <button id="btnPauseMute" class="btn btn-secondary" type="button">
            <img id="pauseMuteIcon" src="./assets/icons/${sfx.isMuted() ? 'audioOff' : 'audioOn'}.png" alt="" />
            <span id="pauseMuteText">${sfx.isMuted() ? '开启音效' : '静音'}</span>
          </button>
          <button id="btnPauseGuide" class="btn btn-secondary" type="button">
            <img src="./assets/icons/information.png" alt="" />
            <span>玩法指引</span>
          </button>
          <button id="btnPauseTitle" class="btn btn-secondary" type="button">
            <img src="./assets/icons/exitRight.png" alt="" />
            <span>返回标题</span>
          </button>
        </div>
      </div>
    </section>

    <section id="resultOverlay" class="overlay hidden">
      <div class="card">
        <div class="badge-row">
          <span id="resultBadge" class="badge"><img src="./assets/icons/trophy.png" alt="" />撤离结算</span>
          <span id="newBestBadge" class="badge new-best hidden"><img src="./assets/icons/star.png" alt="" />新纪录!</span>
        </div>
        <h2 id="resultTitle">撤离成功</h2>
        <p id="resultSub" class="subtitle"></p>
        <div class="stats-grid">
          <div class="stat-box">
            <span class="k">本局得分</span>
            <span id="resScore" class="v">0</span>
          </div>
          <div class="stat-box">
            <span class="k">历史最高分</span>
            <span id="resBest" class="v">0</span>
          </div>
          <div class="stat-box">
            <span class="k">收集零件 / 破坏护甲</span>
            <span id="resParts" class="v">0/3 · 0/3</span>
          </div>
          <div class="stat-box">
            <span class="k">剩余时间 / 体力</span>
            <span id="resRemain" class="v">0s / 0</span>
          </div>
        </div>
        <div class="btn-row">
          <button id="btnNextStage" class="btn btn-success hidden" type="button">
            <img src="./assets/icons/fastForward.png" alt="" />
            <span>推进下一猎区</span>
          </button>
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
  const hudStageEl = document.getElementById('hudStage') as HTMLElement;
  const bannerEl = document.getElementById('banner') as HTMLElement;
  const liveGuideEl = document.getElementById('liveGuide') as HTMLElement;
  const liveGuideIcon = document.getElementById('liveGuideIcon') as HTMLImageElement;
  const liveGuideText = document.getElementById('liveGuideText') as HTMLElement;
  const btnLiveGuideClose = document.getElementById('btnLiveGuideClose') as HTMLButtonElement;
  const touchEl = document.getElementById('touchControls') as HTMLElement;
  const titleOverlay = document.getElementById('titleOverlay') as HTMLElement;
  const guideOverlay = document.getElementById('guideOverlay') as HTMLElement;
  const pauseOverlay = document.getElementById('pauseOverlay') as HTMLElement;
  const resultOverlay = document.getElementById('resultOverlay') as HTMLElement;

  const scorePill = document.getElementById('scorePill') as HTMLElement;
  const scoreEl = document.getElementById('score') as HTMLElement;
  const comboPill = document.getElementById('comboPill') as HTMLElement;
  const comboText = document.getElementById('comboText') as HTMLElement;
  const bestScoreEl = document.getElementById('bestScore') as HTMLElement;
  const titleBestScoreEl = document.getElementById('titleBestScore') as HTMLElement;
  const partsEl = document.getElementById('parts') as HTMLElement;
  const partsPill = document.getElementById('partsPill') as HTMLElement;
  const beastPartsEl = document.getElementById('beastParts') as HTMLElement;
  const staminaEl = document.getElementById('stamina') as HTMLElement;
  const staminaFill = document.getElementById('staminaFill') as HTMLElement;
  const timerEl = document.getElementById('timer') as HTMLElement;
  const timerPill = document.getElementById('timerPill') as HTMLElement;

  const pauseStageTag = document.getElementById('pauseStageTag') as HTMLElement;
  const pauseScoreEl = document.getElementById('pauseScore') as HTMLElement;
  const pausePartsEl = document.getElementById('pauseParts') as HTMLElement;

  const resultTitle = document.getElementById('resultTitle') as HTMLElement;
  const resultSub = document.getElementById('resultSub') as HTMLElement;
  const newBestBadge = document.getElementById('newBestBadge') as HTMLElement;
  const resScore = document.getElementById('resScore') as HTMLElement;
  const resBest = document.getElementById('resBest') as HTMLElement;
  const resParts = document.getElementById('resParts') as HTMLElement;
  const resRemain = document.getElementById('resRemain') as HTMLElement;

  const stageGrid = document.getElementById('stageGrid') as HTMLElement;
  const btnStart = document.getElementById('btnStart') as HTMLButtonElement;
  const btnStartLabel = document.getElementById('btnStartLabel') as HTMLElement;
  const btnNextStage = document.getElementById('btnNextStage') as HTMLButtonElement;
  const btnRestart = document.getElementById('btnRestart') as HTMLButtonElement;
  const btnTitle = document.getElementById('btnTitle') as HTMLButtonElement;
  const btnHudRestart = document.getElementById('btnHudRestart') as HTMLButtonElement;
  const btnPause = document.getElementById('btnPause') as HTMLButtonElement;
  const btnMute = document.getElementById('btnMute') as HTMLButtonElement;
  const muteIcon = document.getElementById('muteIcon') as HTMLImageElement;
  const btnTitleMute = document.getElementById('btnTitleMute') as HTMLButtonElement;
  const titleMuteIcon = document.getElementById('titleMuteIcon') as HTMLImageElement;
  const titleMuteText = document.getElementById('titleMuteText') as HTMLElement;
  const btnTitleGuide = document.getElementById('btnTitleGuide') as HTMLButtonElement;
  const btnGuideClose = document.getElementById('btnGuideClose') as HTMLButtonElement;
  const btnToggleHints = document.getElementById('btnToggleHints') as HTMLButtonElement;
  const toggleHintsText = document.getElementById('toggleHintsText') as HTMLElement;

  const btnResume = document.getElementById('btnResume') as HTMLButtonElement;
  const btnPauseRestart = document.getElementById('btnPauseRestart') as HTMLButtonElement;
  const btnPauseMute = document.getElementById('btnPauseMute') as HTMLButtonElement;
  const pauseMuteIcon = document.getElementById('pauseMuteIcon') as HTMLImageElement;
  const pauseMuteText = document.getElementById('pauseMuteText') as HTMLElement;
  const btnPauseGuide = document.getElementById('btnPauseGuide') as HTMLButtonElement;
  const btnPauseTitle = document.getElementById('btnPauseTitle') as HTMLButtonElement;

  const joyBase = document.getElementById('joyBase') as HTMLElement;
  const joyKnob = document.getElementById('joyKnob') as HTMLElement;
  const btnFire = document.getElementById('btnFire') as HTMLButtonElement;
  const fireAimDot = document.getElementById('fireAimDot') as HTMLElement;
  const fireLabel = document.getElementById('fireLabel') as HTMLElement;
  const btnDash = document.getElementById('btnDash') as HTMLButtonElement;
  const dashRing = document.getElementById('dashRing') as HTMLElement;

  let joyPointerId: number | null = null;
  let firePointerId: number | null = null;

  const resetTouchVisuals = (): void => {
    joyPointerId = null;
    firePointerId = null;
    joyBase.classList.remove('engaged');
    joyKnob.style.transform = 'translate(0px, 0px)';
    btnFire.classList.remove('engaged', 'manual-aim');
    fireAimDot.style.transform = 'translate(0px, 0px)';
    fireLabel.textContent = '射击';
    engine.setTouchMove(0, 0);
    engine.setTouchFire(false);
  };

  const syncMuteButtons = (): void => {
    const muted = sfx.isMuted();
    const iconSrc = `./assets/icons/${muted ? 'audioOff' : 'audioOn'}.png`;
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteIcon.src = iconSrc;
    btnTitleMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    titleMuteIcon.src = iconSrc;
    titleMuteText.textContent = muted ? '已静音' : '音效开';
    pauseMuteIcon.src = iconSrc;
    pauseMuteText.textContent = muted ? '开启音效' : '静音';
  };

  const syncHintToggleLabel = (): void => {
    toggleHintsText.textContent = progress.liveHintsDismissed ? '开启局内提示' : '关闭局内提示';
  };

  const renderStageSelector = (): void => {
    stageGrid.innerHTML = STAGES.map((st, idx) => {
      const stars = '★'.repeat(idx + 1);
      const clearedBest = progress.clearedStages[st.id];
      const escortNote = st.escortCount > 0 ? ` · ${st.escortCount}护卫` : '';
      return `
        <button type="button" class="stage-btn ${idx === selectedStage ? 'selected' : ''}" data-stage="${idx}">
          <div class="s-top">
            <span>${st.name.split(' · ')[1] ?? st.name}</span>
            <span class="s-stars">${stars}</span>
          </div>
          <div class="s-meta">${st.beast.name} · ${st.targetParts}零件 · ${st.timeLimit}s${escortNote}</div>
          ${clearedBest ? `<div class="s-clear">已通关 · 最高 ${clearedBest}</div>` : '<div class="s-meta">待首通</div>'}
        </button>
      `;
    }).join('');

    stageGrid.querySelectorAll<HTMLButtonElement>('.stage-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.unlock();
        sfx.play('ui_click');
        selectedStage = Number(btn.dataset.stage || 0);
        renderStageSelector();
      });
    });
  };

  renderStageSelector();

  const assets = new AssetStore();

  let hasTouchUsed = false;
  const isCompactViewport = (): boolean => window.innerWidth <= 900 || window.innerHeight <= 460;
  const shouldShowTouch = (): boolean => isCompactViewport() || hasTouchUsed;

  window.addEventListener(
    'touchstart',
    () => {
      if (!hasTouchUsed) {
        hasTouchUsed = true;
        touchEl.classList.toggle('active', engine.getPhase() === 'playing' && !guideOpen);
      }
    },
    { passive: true }
  );

  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && hasTouchUsed && !isCompactViewport()) {
      hasTouchUsed = false;
      touchEl.classList.remove('active');
    }
  });

  // DOM diff cache to avoid redundant style recalculations during gameplay
  const domCache = {
    stage: '',
    score: '',
    best: '',
    parts: '',
    beastParts: '',
    stamina: '',
    stamWidth: '',
    timer: '',
    banner: '',
    combo: '',
    guideStep: '',
    guideText: '',
    dashPct: '',
  };

  const syncOverlays = (phase: HudSnapshot['phase']): void => {
    const inMatch = phase === 'playing' || phase === 'paused';
    const isResult = phase === 'victory' || phase === 'defeat';
    hudEl.classList.toggle('hidden', !inMatch);
    guideOverlay.classList.toggle('hidden', !guideOpen);
    titleOverlay.classList.toggle('hidden', guideOpen || phase !== 'title');
    pauseOverlay.classList.toggle('hidden', guideOpen || phase !== 'paused');
    resultOverlay.classList.toggle('hidden', guideOpen || !isResult);
    touchEl.classList.toggle('active', phase === 'playing' && !guideOpen && shouldShowTouch());
    if (phase !== 'playing' || guideOpen) {
      if (joyPointerId !== null || firePointerId !== null) {
        resetTouchVisuals();
      }
    }
  };

  const syncHud = (hud: HudSnapshot): void => {
    if (hud.score > progress.bestScore) {
      progress.bestScore = saveBestScore(hud.score);
    }

    if (hud.phase === 'victory' && lastSavedPhase !== 'victory') {
      const st = STAGES[hud.stageIndex];
      progress = saveStageClear(st.id, hud.score);
      renderStageSelector();
    } else if (hud.phase === 'defeat' && lastSavedPhase !== 'defeat' && hud.score > 0) {
      progress.bestScore = saveBestScore(hud.score);
    }
    lastSavedPhase = hud.phase;

    const displayedBest = Math.max(progress.bestScore, hud.bestScore);
    const stageShort = hud.stageName.split(' · ')[0] ?? hud.stageName;
    if (domCache.stage !== stageShort) {
      domCache.stage = stageShort;
      hudStageEl.textContent = stageShort;
    }

    const scoreStr = String(hud.score);
    if (domCache.score !== scoreStr) {
      domCache.score = scoreStr;
      scoreEl.textContent = scoreStr;
      if (hud.score > lastScoreRendered && hud.phase === 'playing') {
        scorePill.classList.add('score-pop');
        window.clearTimeout(scorePopTimer);
        scorePopTimer = window.setTimeout(() => scorePill.classList.remove('score-pop'), 150);
      }
      lastScoreRendered = hud.score;
    }

    const bestStr = String(displayedBest);
    if (domCache.best !== bestStr) {
      domCache.best = bestStr;
      bestScoreEl.textContent = bestStr;
      titleBestScoreEl.textContent = bestStr;
    }

    if (hud.comboCount >= 2 && hud.phase === 'playing') {
      const cText = `${hud.comboCount}连击 · x${hud.comboMult.toFixed(hud.comboMult % 1 === 0 ? 1 : 2)}`;
      if (domCache.combo !== cText) {
        domCache.combo = cText;
        comboText.textContent = cText;
      }
      comboPill.classList.remove('hidden');
      comboPill.classList.toggle('hot', hud.comboMult >= 1.5);
    } else if (domCache.combo !== '') {
      domCache.combo = '';
      comboPill.classList.add('hidden');
    }

    const partsStr = `${hud.partsCollected}/${hud.partsTarget}`;
    if (domCache.parts !== partsStr) {
      domCache.parts = partsStr;
      partsEl.textContent = partsStr;
    }
    partsPill.classList.toggle('highlight', hud.extractReady);

    const bpStr = `${hud.partsTotal - hud.partsBroken}/${hud.partsTotal}`;
    if (domCache.beastParts !== bpStr) {
      domCache.beastParts = bpStr;
      beastPartsEl.textContent = bpStr;
    }

    const stamPct = `${Math.max(0, Math.min(100, Math.round((hud.stamina / hud.maxStamina) * 100)))}%`;
    if (domCache.stamWidth !== stamPct) {
      domCache.stamWidth = stamPct;
      staminaFill.style.width = stamPct;
    }
    staminaFill.classList.toggle('low', hud.stamina <= 30);

    const stamStr = String(hud.stamina);
    if (domCache.stamina !== stamStr) {
      domCache.stamina = stamStr;
      staminaEl.textContent = stamStr;
    }

    const timerStr = `${hud.timeLeft.toFixed(1)}s`;
    if (domCache.timer !== timerStr) {
      domCache.timer = timerStr;
      timerEl.textContent = timerStr;
    }
    timerPill.classList.toggle('danger', hud.timeLeft <= 15);

    const dashPct = `${Math.round(hud.dashReadyRatio * 100)}%`;
    if (domCache.dashPct !== dashPct) {
      domCache.dashPct = dashPct;
      dashRing.style.setProperty('--dash-pct', dashPct);
      btnDash.classList.toggle('cooling', hud.dashReadyRatio < 0.99);
    }

    const showBanner = Boolean(hud.statusBanner && hud.phase === 'playing');
    if (showBanner) {
      if (domCache.banner !== hud.statusBanner) {
        domCache.banner = hud.statusBanner;
        bannerEl.textContent = hud.statusBanner;
      }
      bannerEl.classList.remove('hidden');
    } else if (domCache.banner !== '') {
      domCache.banner = '';
      bannerEl.classList.add('hidden');
    }

    // Live dismissible contextual guide pill
    const showGuidePill =
      hud.phase === 'playing' && !guideOpen && !progress.liveHintsDismissed && hud.guideHint.step !== 'none';
    liveGuideEl.classList.toggle('hidden', !showGuidePill);
    if (showGuidePill) {
      const compactScreen = window.innerWidth <= 520 || window.innerHeight <= 460;
      const hintStr = compactScreen ? hud.guideHint.shortText : hud.guideHint.text;
      if (domCache.guideText !== hintStr) {
        domCache.guideText = hintStr;
        liveGuideText.textContent = hintStr;
      }
      if (domCache.guideStep !== hud.guideHint.step) {
        domCache.guideStep = hud.guideHint.step;
        liveGuideEl.classList.remove('step-break', 'step-collect', 'step-extract');
        liveGuideEl.classList.add(`step-${hud.guideHint.step}`);
        liveGuideIcon.src =
          hud.guideHint.step === 'extract'
            ? './assets/icons/exitRight.png'
            : hud.guideHint.step === 'collect'
            ? './assets/icons/gear.png'
            : './assets/icons/target.png';
      }
    }

    syncOverlays(hud.phase);

    if (hud.phase === 'paused') {
      pauseStageTag.textContent = hud.stageName;
      pauseScoreEl.textContent = String(hud.score);
      pausePartsEl.textContent = partsStr;
    }

    const isResult = hud.phase === 'victory' || hud.phase === 'defeat';
    if (isResult) {
      newBestBadge.classList.toggle('hidden', !hud.isNewBest);
      if (hud.phase === 'victory') {
        const hasNext = hud.stageIndex + 1 < hud.stageTotal;
        resultTitle.textContent = hasNext ? '撤离成功！' : '全猎区制霸 · 完美撤离！';
        resultSub.textContent = `${hud.stageName} 狩猎完成，额外结算奖励 +${hud.stageBonus} 分。`;
        btnNextStage.classList.toggle('hidden', !hasNext);
      } else {
        resultTitle.textContent = hud.failReason === 'timeout' ? '任务失败 · 撤离超时' : '任务失败 · 体力耗尽';
        resultSub.textContent =
          hud.failReason === 'timeout'
            ? '未能在倒计时归零前登机撤离，请优先集火发光护甲部位并沿绿标冲刺。'
            : '猎手体力耗尽倒地，善用掩体阻挡齐射、按翻滚闪避躲开巨兽冲锋。';
        btnNextStage.classList.add('hidden');
      }
      resScore.textContent = String(hud.score);
      resBest.textContent = String(displayedBest);
      resParts.textContent = `${hud.partsCollected}/${hud.partsTarget} · ${hud.partsBroken}/${hud.partsTotal}`;
      resRemain.textContent = `${hud.timeLeft.toFixed(1)}s / ${hud.stamina}`;
    }
  };

  const engine = new GameEngine(canvas, assets, syncHud, sfx);
  engine.setBestScore(progress.bestScore);
  (window as unknown as { __BEAST_LODE__?: GameEngine }).__BEAST_LODE__ = engine;

  await assets.loadCoreBundle();
  btnStart.disabled = false;
  btnStartLabel.textContent = '开始狩猎';

  engine.startLoop();

  // Auto-pause & input cleanup on background tab switch or window blur
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      resetTouchVisuals();
      engine.clearAllInputs();
      if (engine.getPhase() === 'playing') {
        engine.pause();
      }
    }
  });
  window.addEventListener('blur', () => {
    resetTouchVisuals();
    engine.clearAllInputs();
    if (engine.getPhase() === 'playing') {
      engine.pause();
    }
  });

  // Centralized Keyboard Shortcuts (prevents overlay conflicts)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyM') {
      sfx.toggleMute();
      syncMuteButtons();
      return;
    }
    if (guideOpen) {
      if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        closeGuide();
      }
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (engine.getPhase() === 'playing' || engine.getPhase() === 'paused') {
        engine.togglePause();
      }
      return;
    }
    if (e.code === 'KeyR' && (engine.getPhase() === 'victory' || engine.getPhase() === 'defeat')) {
      sfx.unlock();
      engine.restartCurrentRun();
    }
  });

  window.addEventListener('resize', () => {
    engine.resize();
    resetTouchVisuals();
    syncOverlays(engine.getPhase());
  });

  const openGuide = (fromPlaying: boolean): void => {
    guideReturnToPlaying = fromPlaying;
    guideOpen = true;
    if (fromPlaying && engine.getPhase() === 'playing') {
      engine.pause();
    }
    syncHintToggleLabel();
    syncOverlays(engine.getPhase());
  };

  const closeGuide = (): void => {
    if (!guideOpen) return;
    markGuideSeen();
    progress.guideSeen = true;
    guideOpen = false;
    sfx.unlock();
    sfx.play('ui_confirm');
    if (guideReturnToPlaying) {
      guideReturnToPlaying = false;
      if (engine.getPhase() === 'paused') {
        engine.resume();
      } else {
        void launchStage(selectedStage, false, false);
      }
    } else {
      syncOverlays(engine.getPhase());
    }
  };

  const launchStage = async (stageIdx: number, keepScore: boolean, showFirstGuide: boolean): Promise<void> => {
    if (stageBusy) return;
    stageBusy = true;
    btnStart.disabled = true;
    btnNextStage.disabled = true;
    try {
      const ok = await engine.startStage(stageIdx, keepScore);
      if (ok && showFirstGuide && !progress.guideSeen) {
        openGuide(true);
      }
    } finally {
      stageBusy = false;
      btnStart.disabled = false;
      btnNextStage.disabled = false;
    }
  };

  btnStart.addEventListener('click', () => {
    sfx.unlock();
    void launchStage(selectedStage, false, true);
  });

  btnTitleGuide.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('ui_click');
    openGuide(false);
  });

  btnGuideClose.addEventListener('click', closeGuide);

  btnToggleHints.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('ui_click');
    progress.liveHintsDismissed = !progress.liveHintsDismissed;
    setLiveHintsDismissed(progress.liveHintsDismissed);
    syncHintToggleLabel();
  });

  btnLiveGuideClose.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('ui_click');
    progress.liveHintsDismissed = true;
    setLiveHintsDismissed(true);
    liveGuideEl.classList.add('hidden');
    syncHintToggleLabel();
  });

  btnNextStage.addEventListener('click', () => {
    sfx.unlock();
    const nextIdx = Math.min(STAGES.length - 1, engine.getStageIndex() + 1);
    selectedStage = nextIdx;
    renderStageSelector();
    void launchStage(nextIdx, true, false);
  });

  const safeRestart = (): void => {
    if (stageBusy) return;
    sfx.unlock();
    guideOpen = false;
    guideReturnToPlaying = false;
    resetTouchVisuals();
    engine.restartCurrentRun();
  };

  btnRestart.addEventListener('click', safeRestart);
  btnHudRestart.addEventListener('click', safeRestart);
  btnPauseRestart.addEventListener('click', safeRestart);

  const goTitle = (): void => {
    sfx.unlock();
    sfx.play('ui_click');
    guideOpen = false;
    guideReturnToPlaying = false;
    resetTouchVisuals();
    engine.returnToTitle();
    renderStageSelector();
  };

  btnTitle.addEventListener('click', goTitle);
  btnPauseTitle.addEventListener('click', goTitle);

  btnPause.addEventListener('click', () => {
    if (guideOpen) return;
    sfx.unlock();
    engine.togglePause();
  });

  btnResume.addEventListener('click', () => {
    sfx.unlock();
    engine.resume();
  });

  btnPauseGuide.addEventListener('click', () => {
    sfx.unlock();
    sfx.play('ui_click');
    openGuide(false);
  });

  const handleMuteClick = (): void => {
    sfx.unlock();
    sfx.toggleMute();
    syncMuteButtons();
  };
  btnMute.addEventListener('click', handleMuteClick);
  btnTitleMute.addEventListener('click', handleMuteClick);
  btnPauseMute.addEventListener('click', handleMuteClick);

  // Canvas direct touch tap to orient aim when not touching buttons
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || engine.getPhase() !== 'playing') return;
    hasTouchUsed = true;
    const rect = canvas.getBoundingClientRect();
    engine.aimAtScreen(e.clientX - rect.left, e.clientY - rect.top);
  });

  // Virtual Joystick (Multi-touch isolated Pointer Events)
  const updateJoy = (clientX: number, clientY: number): void => {
    const rect = joyBase.getBoundingClientRect();
    const maxJoyDist = Math.max(24, rect.width * 0.34);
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
    e.preventDefault();
    if (joyPointerId !== null) return;
    sfx.unlock();
    joyPointerId = e.pointerId;
    joyBase.classList.add('engaged');
    try {
      joyBase.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    updateJoy(e.clientX, e.clientY);
  });

  joyBase.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    updateJoy(e.clientX, e.clientY);
  });

  const endJoy = (e: PointerEvent): void => {
    if (e.pointerId !== joyPointerId) return;
    joyPointerId = null;
    joyBase.classList.remove('engaged');
    joyKnob.style.transform = 'translate(0px, 0px)';
    engine.setTouchMove(0, 0);
  };
  joyBase.addEventListener('pointerup', endJoy);
  joyBase.addEventListener('pointercancel', endJoy);
  joyBase.addEventListener('lostpointercapture', () => {
    if (joyPointerId !== null) {
      joyPointerId = null;
      joyBase.classList.remove('engaged');
      joyKnob.style.transform = 'translate(0px, 0px)';
      engine.setTouchMove(0, 0);
    }
  });

  // Dual-mode Touch Fire Button (hold = auto-lock, drag > 12px = manual twin-stick aim)
  const updateFireDrag = (clientX: number, clientY: number): void => {
    const rect = btnFire.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    const maxR = Math.max(22, rect.width * 0.42);
    if (d > 12) {
      const clamped = Math.min(d, maxR);
      const nx = dx / d;
      const ny = dy / d;
      btnFire.classList.add('manual-aim');
      fireAimDot.style.transform = `translate(${nx * clamped * 0.72}px, ${ny * clamped * 0.72}px)`;
      fireLabel.textContent = '瞄准';
      engine.setTouchFire(true, nx, ny);
    } else {
      btnFire.classList.remove('manual-aim');
      fireAimDot.style.transform = 'translate(0px, 0px)';
      fireLabel.textContent = '锁射';
      engine.setTouchFire(true, 0, 0);
    }
  };

  btnFire.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (firePointerId !== null) return;
    sfx.unlock();
    firePointerId = e.pointerId;
    btnFire.classList.add('engaged');
    fireLabel.textContent = '锁射';
    try {
      btnFire.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    engine.setTouchFire(true, 0, 0);
  });

  btnFire.addEventListener('pointermove', (e) => {
    if (e.pointerId !== firePointerId) return;
    updateFireDrag(e.clientX, e.clientY);
  });

  const endFire = (e: PointerEvent): void => {
    if (e.pointerId !== firePointerId) return;
    firePointerId = null;
    btnFire.classList.remove('engaged', 'manual-aim');
    fireAimDot.style.transform = 'translate(0px, 0px)';
    fireLabel.textContent = '射击';
    engine.setTouchFire(false);
  };
  btnFire.addEventListener('pointerup', endFire);
  btnFire.addEventListener('pointercancel', endFire);
  btnFire.addEventListener('lostpointercapture', () => {
    if (firePointerId !== null) {
      firePointerId = null;
      btnFire.classList.remove('engaged', 'manual-aim');
      fireAimDot.style.transform = 'translate(0px, 0px)';
      fireLabel.textContent = '射击';
      engine.setTouchFire(false);
    }
  });

  btnDash.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sfx.unlock();
    engine.triggerDash();
  });
}

void bootstrap();
