import { AssetStore } from './assets';
import { STAGES } from './stages';
import type {
  ArmorPartState,
  BeastState,
  EscortDrone,
  FailReason,
  FloatingText,
  GamePhase,
  HudSnapshot,
  LootItem,
  Obstacle,
  Particle,
  PlayerState,
  Projectile,
  StageConfig,
} from './types';

export interface AudioHook {
  play(name: string): void;
}

const NOOP_AUDIO: AudioHook = {
  play: () => undefined,
};

const TILE_SIZE = 64;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: AssetStore;
  private audio: AudioHook;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private terrainCanvas: HTMLCanvasElement | null = null;
  private stage: StageConfig = STAGES[0];
  private stageIndex = 0;

  private phase: GamePhase = 'title';
  private failReason: FailReason = null;

  private player!: PlayerState;
  private beast!: BeastState;
  private escorts: EscortDrone[] = [];
  private obstacles: Obstacle[] = [];
  private projectiles: Projectile[] = [];
  private loot: LootItem[] = [];
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];

  private score = 0;
  private bestScore = 0;
  private isNewBest = false;
  private stageBonus = 0;
  private partsCollected = 0;
  private timeLeft = 75;
  private extractProgress = 0;
  private extractWasReady = false;
  private statusBanner = '';
  private statusBannerTimer = 0;

  private camX = 0;
  private camY = 0;
  private shakeTimer = 0;
  private shakeMagnitude = 0;
  private hitStopTimer = 0;
  private elapsed = 0;
  private nextEntityId = 1;
  private lowTimeWarned = false;

  // Inputs
  private keys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseActive = false;
  private mouseDown = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchAimX = 0;
  private touchAimY = 0;
  private touchFiring = false;
  private dashQueued = false;

  private rafId = 0;
  private lastFrameTime = 0;
  private viewWidth = 1280;
  private viewHeight = 720;
  private dpr = 1;
  private hudEmitAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    assets: AssetStore,
    onHudUpdate: (hud: HudSnapshot) => void,
    audio?: AudioHook
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = ctx;
    this.assets = assets;
    this.onHudUpdate = onHudUpdate;
    this.audio = audio ?? NOOP_AUDIO;

    this.resize();
    this.resetStageState(0, false);
    this.bindInput();
  }

  public setAudioHook(audio: AudioHook): void {
    this.audio = audio;
  }

  public setBestScore(best: number): void {
    this.bestScore = Math.max(0, Math.floor(best));
    this.emitHud();
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getStageIndex(): number {
    return this.stageIndex;
  }

  public getScore(): number {
    return this.score;
  }

  public getBestScore(): number {
    return this.bestScore;
  }

  public startLoop(): void {
    if (this.rafId) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = clamp(rawDt, 0, 0.05);
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    this.viewWidth = Math.max(320, Math.floor(rect.width || window.innerWidth));
    this.viewHeight = Math.max(320, Math.floor(rect.height || window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.viewWidth * this.dpr);
    this.canvas.height = Math.floor(this.viewHeight * this.dpr);
    this.canvas.style.width = `${this.viewWidth}px`;
    this.canvas.style.height = `${this.viewHeight}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public async startStage(stageIndex: number, keepScore = false): Promise<void> {
    const safeIdx = clamp(stageIndex, 0, STAGES.length - 1);
    const targetStage = STAGES[safeIdx];
    await this.assets.loadBiomeBundle(targetStage.biome);
    if (!keepScore) {
      this.score = 0;
      this.isNewBest = false;
    }
    this.resetStageState(safeIdx, true);
    this.phase = 'playing';
    this.clearInputs();
    this.showBanner(`${targetStage.name} — 破甲收集 ${targetStage.targetParts} 零件后撤离`, 3.4);
    this.audio.play('ui_confirm');
    this.emitHud();
  }

  public restartCurrentRun(): void {
    this.score = 0;
    this.isNewBest = false;
    this.resetStageState(this.stageIndex, true);
    this.phase = 'playing';
    this.clearInputs();
    this.showBanner(`${this.stage.name} — 重新部署`, 2.6);
    this.audio.play('ui_confirm');
    this.emitHud();
  }

  public returnToTitle(): void {
    this.score = 0;
    this.isNewBest = false;
    this.resetStageState(this.stageIndex, false);
    this.phase = 'title';
    this.clearInputs();
    this.emitHud();
  }

  public pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.clearInputs();
    this.audio.play('pause_in');
    this.emitHud();
  }

  public resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.lastFrameTime = performance.now();
    this.audio.play('pause_out');
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.pause();
    } else if (this.phase === 'paused') {
      this.resume();
    }
  }

  public setTouchMove(dx: number, dy: number): void {
    this.touchMoveX = clamp(dx, -1, 1);
    this.touchMoveY = clamp(dy, -1, 1);
  }

  public setTouchFire(active: boolean, aimDx = 0, aimDy = 0): void {
    this.touchFiring = active;
    if (Math.hypot(aimDx, aimDy) > 0.15) {
      this.touchAimX = aimDx;
      this.touchAimY = aimDy;
    } else if (!active) {
      this.touchAimX = 0;
      this.touchAimY = 0;
    }
  }

  public triggerDash(): void {
    if (this.phase === 'playing') {
      this.dashQueued = true;
    }
  }

  public getDebugSnapshot(): {
    phase: GamePhase;
    score: number;
    stamina: number;
    timeLeft: number;
    partsCollected: number;
    partsTarget: number;
    partsBroken: number;
    playerX: number;
    playerY: number;
    beastX: number;
    beastY: number;
    extractX: number;
    extractY: number;
  } {
    return {
      phase: this.phase,
      score: this.score,
      stamina: Math.round(this.player.stamina),
      timeLeft: Number(this.timeLeft.toFixed(1)),
      partsCollected: this.partsCollected,
      partsTarget: this.stage.targetParts,
      partsBroken: this.beast.parts.filter((p) => p.broken).length,
      playerX: Math.round(this.player.x),
      playerY: Math.round(this.player.y),
      beastX: Math.round(this.beast.x),
      beastY: Math.round(this.beast.y),
      extractX: this.stage.extractZone.x,
      extractY: this.stage.extractZone.y,
    };
  }

  private clearInputs(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchAimX = 0;
    this.touchAimY = 0;
    this.touchFiring = false;
    this.dashQueued = false;
  }

  private resetStageState(index: number, rebuildTerrain: boolean): void {
    this.stageIndex = index;
    this.stage = STAGES[index];
    this.failReason = null;
    this.stageBonus = 0;
    this.partsCollected = 0;
    this.timeLeft = this.stage.timeLimit;
    this.extractProgress = 0;
    this.extractWasReady = false;
    this.lowTimeWarned = false;
    this.statusBanner = '';
    this.statusBannerTimer = 0;
    this.shakeTimer = 0;
    this.hitStopTimer = 0;

    this.obstacles = this.stage.obstacles.map((o) => ({ ...o }));
    this.projectiles = [];
    this.loot = [];
    this.particles = [];
    this.texts = [];

    this.player = {
      x: this.stage.playerSpawn.x,
      y: this.stage.playerSpawn.y,
      vx: 0,
      vy: 0,
      aimAngle: -0.45,
      radius: 20,
      stamina: 100,
      maxStamina: 100,
      fireCooldown: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      invulnTimer: 0.6,
      hitFlash: 0,
      muzzleFlash: 0,
      stepTimer: 0,
    };

    const bc = this.stage.beast;
    const parts: ArmorPartState[] = bc.parts.map((p) => ({
      ...p,
      hp: p.maxHp,
      broken: false,
      hitFlash: 0,
      worldX: bc.x + p.offsetX,
      worldY: bc.y + p.offsetY,
    }));

    this.beast = {
      name: bc.name,
      title: bc.title,
      x: bc.x,
      y: bc.y,
      vx: 0,
      vy: 0,
      angle: Math.atan2(this.player.y - bc.y, this.player.x - bc.x),
      radius: bc.radius,
      hullHp: bc.hullHp,
      maxHullHp: bc.hullHp,
      moveSpeed: bc.moveSpeed,
      chargeSpeed: bc.chargeSpeed,
      volleyCount: bc.volleyCount,
      volleySpeed: bc.volleySpeed,
      attackCooldown: bc.attackCooldown,
      bodySpriteKey: bc.bodySpriteKey,
      flankSpriteKey: bc.flankSpriteKey,
      behavior: 'stalk',
      behaviorTimer: 0,
      attackTimer: 2.2,
      chargeDirX: 1,
      chargeDirY: 0,
      hitFlash: 0,
      stompPhase: 0,
      parts,
    };
    this.syncBeastParts();

    this.escorts = [];
    for (let i = 0; i < this.stage.escortCount; i++) {
      const a = (i / Math.max(1, this.stage.escortCount)) * Math.PI * 2 + 0.6;
      const ex = clamp(bc.x + Math.cos(a) * 190, 90, this.stage.worldWidth - 90);
      const ey = clamp(bc.y + Math.sin(a) * 160, 90, this.stage.worldHeight - 90);
      this.escorts.push({
        id: `escort-${i}`,
        x: ex,
        y: ey,
        vx: 0,
        vy: 0,
        angle: a,
        radius: 20,
        hp: 65,
        maxHp: 65,
        speed: 108 + i * 8,
        fireTimer: 1.5 + i * 0.7,
        hitFlash: 0,
        spriteKey: this.stage.escortSpriteKey,
      });
    }

    this.camX = this.player.x - this.viewWidth * 0.5;
    this.camY = this.player.y - this.viewHeight * 0.5;
    this.clampCamera();

    if (rebuildTerrain || !this.terrainCanvas) {
      this.buildTerrainCache();
    }
  }

  private buildTerrainCache(): void {
    const w = this.stage.worldWidth;
    const h = this.stage.worldHeight;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (!octx) return;

    // Fallback ground fill before tiles draw
    const bgMap: Record<StageConfig['biome'], string> = {
      rustbone: '#8a4c32',
      crystal: '#6b4738',
      scrapyard: '#544a45',
      frostsalt: '#8eb3b8',
    };
    octx.fillStyle = bgMap[this.stage.biome];
    octx.fillRect(0, 0, w, h);

    const cols = Math.ceil(w / TILE_SIZE);
    const rows = Math.ceil(h / TILE_SIZE);

    const pathRowA = Math.floor(rows * 0.52);
    const pathColA = Math.floor(cols * 0.54);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const hash = ((r * 73856093) ^ (c * 19349663) ^ (this.stageIndex * 83492791)) >>> 0;
        let tileKey = this.stage.baseTileKeys[hash % this.stage.baseTileKeys.length];

        const onHoriz = r === pathRowA;
        const onVert = c === pathColA;
        if (onHoriz && onVert && this.stage.pathTileKeys.length >= 3) {
          tileKey = this.stage.pathTileKeys[2];
        } else if (onVert && this.stage.pathTileKeys.length >= 1) {
          tileKey = this.stage.pathTileKeys[0];
        } else if (onHoriz && this.stage.pathTileKeys.length >= 2) {
          tileKey = this.stage.pathTileKeys[1];
        } else if (hash % 13 === 0 && this.stage.accentTileKeys.length > 0) {
          tileKey = this.stage.accentTileKeys[hash % this.stage.accentTileKeys.length];
        }

        const img = this.assets.get(tileKey);
        if (img) {
          octx.drawImage(img, c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // Subtle biome atmosphere tint & arena perimeter danger border
    if (this.stage.biome === 'crystal') {
      octx.fillStyle = 'rgba(20, 46, 54, 0.24)';
      octx.fillRect(0, 0, w, h);
    } else if (this.stage.biome === 'scrapyard') {
      octx.fillStyle = 'rgba(28, 28, 36, 0.34)';
      octx.fillRect(0, 0, w, h);
    } else if (this.stage.biome === 'frostsalt') {
      octx.fillStyle = 'rgba(20, 35, 52, 0.14)';
      octx.fillRect(0, 0, w, h);
    } else {
      octx.fillStyle = 'rgba(22, 12, 8, 0.16)';
      octx.fillRect(0, 0, w, h);
    }

    // Scatter subtle decorative pebbles/cracks on terrain (non-blocking visual detail)
    const pebbleKeys = ['env_03', 'env_17'];
    for (let i = 0; i < 28; i++) {
      const h1 = ((i * 2654435761) ^ (this.stageIndex * 97531)) >>> 0;
      const px = 70 + (h1 % (w - 140));
      const py = 70 + (((h1 >>> 8) * 1597334677) % (h - 140));
      const pImg = this.assets.get(pebbleKeys[i % pebbleKeys.length]);
      if (pImg) {
        octx.globalAlpha = 0.65;
        octx.drawImage(pImg, px - 14, py - 14, 28, 28);
        octx.globalAlpha = 1;
      }
    }

    // Canyon perimeter boundary line
    octx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
    octx.lineWidth = 4;
    octx.setLineDash([18, 12]);
    octx.strokeRect(20, 20, w - 40, h - 40);
    octx.setLineDash([]);

    this.terrainCanvas = off;
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (code === 'KeyP' || code === 'Escape') {
        if (this.phase === 'playing' || this.phase === 'paused') {
          this.togglePause();
        }
        return;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
        this.dashQueued = true;
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearInputs();
    });

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseScreenX = e.clientX - rect.left;
      this.mouseScreenY = e.clientY - rect.top;
      this.mouseActive = true;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.phase !== 'playing') return;
      const rect = this.canvas.getBoundingClientRect();
      this.mouseScreenX = e.clientX - rect.left;
      this.mouseScreenY = e.clientY - rect.top;
      this.mouseActive = true;
      if (e.button === 0) {
        this.mouseDown = true;
      } else if (e.button === 2) {
        this.dashQueued = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDown = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  }

  private showBanner(msg: string, duration = 2.6): void {
    this.statusBanner = msg;
    this.statusBannerTimer = duration;
  }

  private addShake(mag: number, dur: number): void {
    if (mag >= this.shakeMagnitude || this.shakeTimer <= 0) {
      this.shakeMagnitude = mag;
      this.shakeTimer = dur;
    }
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      this.isNewBest = true;
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    sizeMin = 2.5,
    sizeMax = 6,
    lifeMax = 0.45
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const maxLife = lifeMax * (0.65 + Math.random() * 0.55);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        life: maxLife,
        maxLife,
        color,
        drag: 0.91,
      });
    }
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.texts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
      scale,
    });
  }

  private update(dt: number): void {
    this.elapsed += dt;
    if (this.phase !== 'playing') {
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer <= 0) {
        this.statusBanner = '';
      }
    }

    // Countdown timer
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 15 && !this.lowTimeWarned) {
      this.lowTimeWarned = true;
      this.showBanner('警报：撤离倒计时不足 15 秒！', 2.8);
      this.audio.play('low_alert');
    }
    if (this.timeLeft <= 0) {
      this.triggerDefeat('timeout');
      return;
    }

    this.updatePlayer(dt);
    this.updateBeast(dt);
    this.updateEscorts(dt);
    this.updateProjectiles(dt);
    this.updateLoot(dt);
    this.updateExtraction(dt);
    this.updateEffects(dt);
    this.updateCamera(dt);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private findAutoAimAngle(): number {
    let bestTarget: { x: number; y: number; score: number } | null = null;
    for (const part of this.beast.parts) {
      if (part.broken) continue;
      const d = dist(this.player.x, this.player.y, part.worldX, part.worldY);
      if (!bestTarget || d < bestTarget.score) {
        bestTarget = { x: part.worldX, y: part.worldY, score: d };
      }
    }
    for (const drone of this.escorts) {
      const d = dist(this.player.x, this.player.y, drone.x, drone.y) + 40;
      if (!bestTarget || d < bestTarget.score) {
        bestTarget = { x: drone.x, y: drone.y, score: d };
      }
    }
    if (!bestTarget) {
      bestTarget = { x: this.beast.x, y: this.beast.y, score: 0 };
    }
    return Math.atan2(bestTarget.y - this.player.y, bestTarget.x - this.player.x);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.muzzleFlash = Math.max(0, p.muzzleFlash - dt);

    let mx = this.touchMoveX;
    let my = this.touchMoveY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    const mLen = Math.hypot(mx, my);
    if (mLen > 1) {
      mx /= mLen;
      my /= mLen;
    }

    // Dash trigger
    if (this.dashQueued) {
      this.dashQueued = false;
      if (p.dashCooldown <= 0 && p.stamina > 12) {
        p.dashTimer = 0.2;
        p.dashCooldown = 1.25;
        p.invulnTimer = Math.max(p.invulnTimer, 0.28);
        if (mLen > 0.1) {
          p.dashDirX = mx;
          p.dashDirY = my;
        } else {
          p.dashDirX = Math.cos(p.aimAngle);
          p.dashDirY = Math.sin(p.aimAngle);
        }
        p.stamina = Math.max(1, p.stamina - 6);
        this.spawnParticles(p.x, p.y, 10, '#f59e0b', 40, 140, 3, 6, 0.35);
        this.audio.play('dash_whoosh');
      }
    }

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = p.dashDirX * 520;
      p.vy = p.dashDirY * 520;
      if (Math.random() < 0.65) {
        this.spawnParticles(p.x, p.y, 1, '#fde68a', 10, 40, 3, 5, 0.2);
      }
    } else {
      const baseSpeed = 235;
      p.vx = mx * baseSpeed;
      p.vy = my * baseSpeed;
      if (mLen > 0.2) {
        p.stepTimer -= dt;
        if (p.stepTimer <= 0) {
          p.stepTimer = 0.34;
          this.spawnParticles(p.x, p.y + 12, 2, 'rgba(214, 182, 144, 0.7)', 10, 36, 2, 4, 0.28);
          this.audio.play('step_01');
        }
      }
    }

    p.x = clamp(p.x + p.vx * dt, 44, this.stage.worldWidth - 44);
    p.y = clamp(p.y + p.vy * dt, 44, this.stage.worldHeight - 44);
    this.resolveObstacles(p);

    // Aim direction
    const keyFire = this.keys.has('Space') || this.keys.has('KeyJ');
    if (Math.hypot(this.touchAimX, this.touchAimY) > 0.15) {
      p.aimAngle = Math.atan2(this.touchAimY, this.touchAimX);
    } else if (this.touchFiring || keyFire) {
      p.aimAngle = this.findAutoAimAngle();
    } else if (this.mouseActive) {
      const worldMouseX = this.camX + this.mouseScreenX;
      const worldMouseY = this.camY + this.mouseScreenY;
      p.aimAngle = Math.atan2(worldMouseY - p.y, worldMouseX - p.x);
    } else if (mLen > 0.1) {
      p.aimAngle = Math.atan2(my, mx);
    }

    // Fire weapon
    const wantsFire = this.mouseDown || keyFire || this.touchFiring;
    if (wantsFire && p.fireCooldown <= 0) {
      this.firePlayerShot();
    }
  }

  private firePlayerShot(): void {
    const p = this.player;
    p.fireCooldown = 0.16;
    p.muzzleFlash = 0.08;
    const spread = (Math.random() - 0.5) * 0.06;
    const a = p.aimAngle + spread;
    const muzzleX = p.x + Math.cos(a) * 24;
    const muzzleY = p.y + Math.sin(a) * 24;
    const speed = 720;

    this.projectiles.push({
      id: this.nextEntityId++,
      fromPlayer: true,
      x: muzzleX,
      y: muzzleY,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      radius: 6,
      damage: 20,
      life: 1.1,
      color: '#38bdf8',
      trailX: muzzleX,
      trailY: muzzleY,
    });

    this.spawnParticles(muzzleX, muzzleY, 4, '#bae6fd', 70, 160, 2, 4, 0.16);
    this.addShake(1.6, 0.06);
    this.audio.play('shot_rifle');
  }

  private resolveObstacles(entity: { x: number; y: number; radius: number }): void {
    for (const obs of this.obstacles) {
      const dx = entity.x - obs.x;
      const dy = entity.y - obs.y;
      const d = Math.hypot(dx, dy);
      const minD = entity.radius + obs.radius;
      if (d < minD && d > 0.001) {
        const push = minD - d;
        entity.x += (dx / d) * push;
        entity.y += (dy / d) * push;
      }
    }
  }

  private syncBeastParts(): void {
    const b = this.beast;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    for (const part of b.parts) {
      part.worldX = b.x + part.offsetX * cos - part.offsetY * sin;
      part.worldY = b.y + part.offsetX * sin + part.offsetY * cos;
    }
  }

  private updateBeast(dt: number): void {
    const b = this.beast;
    const p = this.player;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    for (const part of b.parts) {
      part.hitFlash = Math.max(0, part.hitFlash - dt);
    }

    const toPlayerAngle = Math.atan2(p.y - b.y, p.x - b.x);
    const distToPlayer = dist(b.x, b.y, p.x, p.y);
    const brokenCount = b.parts.filter((pt) => pt.broken).length;
    const rageMult = 1 + brokenCount * 0.1;

    if (b.behavior === 'stagger') {
      b.behaviorTimer -= dt;
      b.vx *= 0.85;
      b.vy *= 0.85;
      if (b.behaviorTimer <= 0) {
        b.behavior = 'stalk';
        b.attackTimer = 1.4;
      }
    } else if (b.behavior === 'telegraph_charge') {
      b.behaviorTimer -= dt;
      b.angle += angleDiff(b.angle, toPlayerAngle) * Math.min(1, dt * 4.5);
      b.chargeDirX = Math.cos(b.angle);
      b.chargeDirY = Math.sin(b.angle);
      b.vx = 0;
      b.vy = 0;
      if (b.behaviorTimer <= 0) {
        b.behavior = 'charge';
        b.behaviorTimer = 0.92;
        this.addShake(5.5, 0.22);
        this.audio.play('beast_cannon');
      }
    } else if (b.behavior === 'charge') {
      b.behaviorTimer -= dt;
      const spd = b.chargeSpeed * rageMult;
      b.vx = b.chargeDirX * spd;
      b.vy = b.chargeDirY * spd;
      b.x = clamp(b.x + b.vx * dt, 72, this.stage.worldWidth - 72);
      b.y = clamp(b.y + b.vy * dt, 72, this.stage.worldHeight - 72);
      if (Math.random() < 0.7) {
        this.spawnParticles(b.x, b.y, 2, '#d97706', 30, 110, 4, 7, 0.32);
      }

      // Check rock crash for tactical stun!
      let crashedRock = false;
      for (const obs of this.obstacles) {
        if (dist(b.x, b.y, obs.x, obs.y) < b.radius * 0.75 + obs.radius) {
          crashedRock = true;
          this.resolveObstacles(b);
          break;
        }
      }
      if (crashedRock) {
        b.behavior = 'stagger';
        b.behaviorTimer = 1.35;
        this.addShake(7, 0.28);
        this.spawnParticles(b.x, b.y, 18, '#fbbf24', 80, 220, 3, 7, 0.5);
        this.spawnText(b.x, b.y - 68, '撞岩晕眩! +100', '#fde047', 1.15);
        this.addScore(100);
        this.audio.play('part_break');
      } else if (b.behaviorTimer <= 0) {
        b.behavior = 'stalk';
        b.attackTimer = b.attackCooldown / rageMult;
      }
    } else if (b.behavior === 'telegraph_volley') {
      b.behaviorTimer -= dt;
      b.angle += angleDiff(b.angle, toPlayerAngle) * Math.min(1, dt * 5);
      b.vx = 0;
      b.vy = 0;
      if (b.behaviorTimer <= 0) {
        this.fireBeastVolley();
        b.behavior = 'stalk';
        b.attackTimer = b.attackCooldown / rageMult;
      }
    } else {
      // Stalk (moderate turn speed so player can flank rear/dorsal armor parts!)
      b.angle += angleDiff(b.angle, toPlayerAngle) * Math.min(1, dt * 1.55);
      const speed = b.moveSpeed * rageMult;
      const desiredDist = 210;
      if (distToPlayer > desiredDist) {
        b.vx = Math.cos(b.angle) * speed;
        b.vy = Math.sin(b.angle) * speed;
      } else {
        // Strafe slowly so player can flank parts
        b.vx = Math.cos(b.angle + Math.PI * 0.5) * speed * 0.55;
        b.vy = Math.sin(b.angle + Math.PI * 0.5) * speed * 0.55;
      }
      b.x = clamp(b.x + b.vx * dt, 72, this.stage.worldWidth - 72);
      b.y = clamp(b.y + b.vy * dt, 72, this.stage.worldHeight - 72);
      this.resolveObstacles(b);

      b.stompPhase += dt * 4.2;
      b.attackTimer -= dt;
      if (b.attackTimer <= 0) {
        if (distToPlayer < 420 && Math.random() < 0.55) {
          b.behavior = 'telegraph_charge';
          b.behaviorTimer = 0.85;
          b.chargeDirX = Math.cos(toPlayerAngle);
          b.chargeDirY = Math.sin(toPlayerAngle);
        } else {
          b.behavior = 'telegraph_volley';
          b.behaviorTimer = 0.72;
        }
      }
    }

    this.syncBeastParts();

    // Beast body contact damages player
    if (dist(p.x, p.y, b.x, b.y) < p.radius + b.radius * 0.84) {
      const dmg = b.behavior === 'charge' ? 26 : 16;
      this.damagePlayer(dmg, b.x, b.y);
    }
  }

  private fireBeastVolley(): void {
    const b = this.beast;
    const count = b.volleyCount;
    const arc = Math.min(Math.PI * 0.75, 0.24 * (count - 1));
    const startAngle = b.angle - arc * 0.5;
    for (let i = 0; i < count; i++) {
      const a = count === 1 ? b.angle : startAngle + (arc * i) / (count - 1);
      const sx = b.x + Math.cos(a) * (b.radius + 10);
      const sy = b.y + Math.sin(a) * (b.radius + 10);
      this.projectiles.push({
        id: this.nextEntityId++,
        fromPlayer: false,
        x: sx,
        y: sy,
        vx: Math.cos(a) * b.volleySpeed,
        vy: Math.sin(a) * b.volleySpeed,
        radius: 8,
        damage: 14,
        life: 2.2,
        color: '#fb7185',
        trailX: sx,
        trailY: sy,
      });
    }
    this.addShake(3.8, 0.16);
    this.audio.play('beast_cannon');
  }

  private updateEscorts(dt: number): void {
    const p = this.player;
    for (let i = this.escorts.length - 1; i >= 0; i--) {
      const d = this.escorts[i];
      d.hitFlash = Math.max(0, d.hitFlash - dt);
      const a = Math.atan2(p.y - d.y, p.x - d.x);
      d.angle = a;
      const dp = dist(d.x, d.y, p.x, p.y);
      if (dp > 220) {
        d.x = clamp(d.x + Math.cos(a) * d.speed * dt, 48, this.stage.worldWidth - 48);
        d.y = clamp(d.y + Math.sin(a) * d.speed * dt, 48, this.stage.worldHeight - 48);
        this.resolveObstacles(d);
      }
      d.fireTimer -= dt;
      if (d.fireTimer <= 0 && dp < 480) {
        d.fireTimer = 2.4;
        const sx = d.x + Math.cos(a) * 20;
        const sy = d.y + Math.sin(a) * 20;
        this.projectiles.push({
          id: this.nextEntityId++,
          fromPlayer: false,
          x: sx,
          y: sy,
          vx: Math.cos(a) * 250,
          vy: Math.sin(a) * 250,
          radius: 6,
          damage: 10,
          life: 1.9,
          color: '#f97316',
          trailX: sx,
          trailY: sy,
        });
        this.audio.play('shot_heavy');
      }
      if (dp < p.radius + d.radius) {
        this.damagePlayer(10, d.x, d.y);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.trailX = pr.x;
      pr.trailY = pr.y;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;

      if (
        pr.life <= 0 ||
        pr.x < 10 ||
        pr.y < 10 ||
        pr.x > this.stage.worldWidth - 10 ||
        pr.y > this.stage.worldHeight - 10
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Obstacle block
      let blocked = false;
      for (const obs of this.obstacles) {
        if (dist(pr.x, pr.y, obs.x, obs.y) < obs.radius + pr.radius) {
          this.spawnParticles(pr.x, pr.y, 5, '#cbd5e1', 40, 130, 2, 4, 0.22);
          blocked = true;
          break;
        }
      }
      if (blocked) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.fromPlayer) {
        let consumed = false;

        // 1. Check individual intact armor parts first
        for (const part of this.beast.parts) {
          if (part.broken) continue;
          if (dist(pr.x, pr.y, part.worldX, part.worldY) <= part.radius + pr.radius) {
            this.hitArmorPart(part, pr.damage, pr.x, pr.y);
            consumed = true;
            break;
          }
        }

        // 2. Check escort drones
        if (!consumed) {
          for (let j = this.escorts.length - 1; j >= 0; j--) {
            const drone = this.escorts[j];
            if (dist(pr.x, pr.y, drone.x, drone.y) <= drone.radius + pr.radius) {
              drone.hp -= pr.damage;
              drone.hitFlash = 0.12;
              this.spawnParticles(pr.x, pr.y, 7, '#fb923c', 50, 150, 2, 4, 0.25);
              this.spawnText(drone.x, drone.y - 20, `-${pr.damage}`, '#fed7aa', 0.9);
              this.addScore(15);
              this.audio.play('armor_hit');
              if (drone.hp <= 0) {
                this.spawnParticles(drone.x, drone.y, 18, '#f97316', 70, 220, 3, 7, 0.45);
                this.spawnText(drone.x, drone.y - 28, '击毁护卫机 +120', '#fde047', 1.05);
                this.addScore(120);
                this.dropLoot(drone.x, drone.y, 'stamina', 18);
                this.escorts.splice(j, 1);
                this.audio.play('part_break');
              }
              consumed = true;
              break;
            }
          }
        }

        // 3. Check beast hull (slightly tighter core hitbox so flanking shots reach dorsal parts)
        if (!consumed && dist(pr.x, pr.y, this.beast.x, this.beast.y) <= this.beast.radius * 0.78 + pr.radius) {
          const intactParts = this.beast.parts.some((pt) => !pt.broken);
          const hullDmg = intactParts ? Math.round(pr.damage * 0.4) : pr.damage;
          this.beast.hullHp = Math.max(0, this.beast.hullHp - hullDmg);
          this.beast.hitFlash = 0.1;
          this.spawnParticles(pr.x, pr.y, 5, intactParts ? '#94a3b8' : '#f87171', 40, 120, 2, 4, 0.22);
          this.spawnText(pr.x, pr.y - 14, intactParts ? `-${hullDmg} 护甲减伤` : `-${hullDmg}`, intactParts ? '#cbd5e1' : '#fca5a5', 0.85);
          this.addScore(intactParts ? 8 : 22);
          this.audio.play('metal_clink');
          if (this.beast.hullHp <= 0 && !intactParts) {
            this.beast.hullHp = this.beast.maxHullHp * 0.5;
            this.beast.behavior = 'stagger';
            this.beast.behaviorTimer = 1.6;
            this.spawnText(this.beast.x, this.beast.y - 72, '巨兽重创硬直! +200', '#38bdf8', 1.2);
            this.addScore(200);
            this.dropLoot(this.beast.x, this.beast.y, 'part', 180);
            this.audio.play('beast_blast');
          }
          consumed = true;
        }

        if (consumed) {
          this.projectiles.splice(i, 1);
        }
      } else {
        // Enemy projectile vs player
        if (dist(pr.x, pr.y, this.player.x, this.player.y) <= this.player.radius + pr.radius) {
          this.damagePlayer(pr.damage, pr.x, pr.y);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private hitArmorPart(part: ArmorPartState, dmg: number, hitX: number, hitY: number): void {
    part.hp = Math.max(0, part.hp - dmg);
    part.hitFlash = 0.13;
    this.spawnParticles(hitX, hitY, 9, '#fbbf24', 60, 190, 2.5, 5, 0.28);
    this.spawnText(part.worldX, part.worldY - 22, `-${dmg}`, '#fde047', 0.95);
    this.addScore(18);
    this.audio.play('armor_hit');

    if (part.hp <= 0) {
      part.broken = true;
      this.hitStopTimer = 0.04;
      this.addShake(8, 0.3);
      this.spawnParticles(part.worldX, part.worldY, 26, '#f59e0b', 90, 290, 3.5, 8, 0.58);
      this.spawnParticles(part.worldX, part.worldY, 12, '#fef08a', 60, 200, 2.5, 6, 0.45);
      this.spawnText(part.worldX, part.worldY - 36, `破坏 ${part.name}! +${part.scoreValue}`, '#4ade80', 1.25);
      this.addScore(part.scoreValue);
      this.beast.behavior = 'stagger';
      this.beast.behaviorTimer = 1.2;
      this.showBanner(`部位破坏：${part.name}！快拾取掉落零件`, 2.8);
      this.audio.play('part_break');

      for (let i = 0; i < part.lootCount; i++) {
        this.dropLoot(part.worldX, part.worldY, 'part', 150);
      }
      this.dropLoot(part.worldX, part.worldY, 'stamina', 22);
      this.emitHud();
    }
  }

  private dropLoot(x: number, y: number, kind: 'part' | 'stamina', value: number): void {
    const a = Math.random() * Math.PI * 2;
    const spd = 95 + Math.random() * 85;
    this.loot.push({
      id: this.nextEntityId++,
      kind,
      x: clamp(x, 60, this.stage.worldWidth - 60),
      y: clamp(y, 60, this.stage.worldHeight - 60),
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      radius: 18,
      value,
      spriteKey: kind === 'part' ? (Math.random() < 0.5 ? 'env_08' : 'env_10') : 'env_09',
      bobPhase: Math.random() * Math.PI * 2,
      collected: false,
    });
  }

  private updateLoot(dt: number): void {
    const p = this.player;
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const item = this.loot[i];
      item.bobPhase += dt * 4.5;
      item.x = clamp(item.x + item.vx * dt, 48, this.stage.worldWidth - 48);
      item.y = clamp(item.y + item.vy * dt, 48, this.stage.worldHeight - 48);
      item.vx *= Math.pow(0.06, dt);
      item.vy *= Math.pow(0.06, dt);

      const d = dist(item.x, item.y, p.x, p.y);
      if (d < 115) {
        const pull = 340 * dt;
        item.x += ((p.x - item.x) / Math.max(1, d)) * pull;
        item.y += ((p.y - item.y) / Math.max(1, d)) * pull;
      }

      if (d < p.radius + item.radius + 6) {
        if (item.kind === 'part') {
          this.partsCollected += 1;
          this.addScore(item.value);
          this.spawnParticles(item.x, item.y, 14, '#fde047', 60, 180, 2.5, 5, 0.4);
          this.spawnText(p.x, p.y - 30, `零件 +1 (+${item.value})`, '#fde047', 1.1);
          this.audio.play('pickup_part');
          if (this.partsCollected >= this.stage.targetParts && !this.extractWasReady) {
            this.extractWasReady = true;
            this.showBanner('零件达标！运输撤离点已激活，按绿标撤离！', 4.0);
            this.audio.play('extract_ready');
          }
        } else {
          const before = p.stamina;
          p.stamina = Math.min(p.maxStamina, p.stamina + item.value);
          const gained = Math.round(p.stamina - before);
          this.spawnParticles(item.x, item.y, 10, '#4ade80', 50, 140, 2, 4, 0.35);
          this.spawnText(p.x, p.y - 26, `体力 +${gained}`, '#4ade80', 1.0);
          this.audio.play('loot_chime');
        }
        this.loot.splice(i, 1);
        this.emitHud();
      }
    }
  }

  private updateExtraction(dt: number): void {
    const ready = this.partsCollected >= this.stage.targetParts;
    if (!ready) {
      this.extractProgress = 0;
      return;
    }
    const ez = this.stage.extractZone;
    const inside = dist(this.player.x, this.player.y, ez.x, ez.y) <= ez.radius;
    if (inside) {
      this.extractProgress = Math.min(1, this.extractProgress + dt / this.stage.extractDuration);
      if (Math.random() < 0.45) {
        this.spawnParticles(
          this.player.x + (Math.random() - 0.5) * 40,
          this.player.y + 10,
          1,
          '#4ade80',
          20,
          75,
          2,
          5,
          0.35
        );
      }
      if (this.extractProgress >= 1) {
        this.triggerVictory();
      }
    } else {
      this.extractProgress = Math.max(0, this.extractProgress - dt * 0.45);
    }
  }

  private damagePlayer(amount: number, sourceX: number, sourceY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0) return;

    p.stamina = Math.max(0, p.stamina - amount);
    p.invulnTimer = 0.65;
    p.hitFlash = 0.25;

    const a = Math.atan2(p.y - sourceY, p.x - sourceX);
    p.x = clamp(p.x + Math.cos(a) * 26, 44, this.stage.worldWidth - 44);
    p.y = clamp(p.y + Math.sin(a) * 26, 44, this.stage.worldHeight - 44);
    this.resolveObstacles(p);

    this.addShake(7.5, 0.24);
    this.spawnParticles(p.x, p.y, 16, '#ef4444', 60, 200, 3, 6, 0.4);
    this.spawnText(p.x, p.y - 30, `-${amount} 体力`, '#f87171', 1.15);
    this.audio.play('player_hit');

    if (p.stamina <= 0) {
      this.triggerDefeat('stamina');
      return;
    }
    this.emitHud();
  }

  private triggerVictory(): void {
    const timeBonus = Math.round(this.timeLeft * 12);
    const staminaBonus = Math.round(this.player.stamina * 4);
    const extraPartsBonus = Math.max(0, this.partsCollected - this.stage.targetParts) * 180;
    this.stageBonus = timeBonus + staminaBonus + extraPartsBonus;
    this.addScore(this.stageBonus);
    this.phase = 'victory';
    this.clearInputs();
    this.audio.play('extract_win');
    this.emitHud();
  }

  private triggerDefeat(reason: 'stamina' | 'timeout'): void {
    this.failReason = reason;
    this.phase = 'defeat';
    this.clearInputs();
    this.audio.play('mission_fail');
    this.emitHud();
  }

  private updateEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(pt.drag, dt * 60);
      pt.vy *= Math.pow(pt.drag, dt * 60);
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.y += t.vy * dt;
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    const lookX = Math.cos(this.player.aimAngle) * 46;
    const lookY = Math.sin(this.player.aimAngle) * 46;
    const targetX = this.player.x + lookX - this.viewWidth * 0.5;
    const targetY = this.player.y + lookY - this.viewHeight * 0.5;
    const t = Math.min(1, dt * 7.5);
    this.camX += (targetX - this.camX) * t;
    this.camY += (targetY - this.camY) * t;
    this.clampCamera();
  }

  private clampCamera(): void {
    const maxX = Math.max(0, this.stage.worldWidth - this.viewWidth);
    const maxY = Math.max(0, this.stage.worldHeight - this.viewHeight);
    if (this.stage.worldWidth <= this.viewWidth) {
      this.camX = -(this.viewWidth - this.stage.worldWidth) * 0.5;
    } else {
      this.camX = clamp(this.camX, 0, maxX);
    }
    if (this.stage.worldHeight <= this.viewHeight) {
      this.camY = -(this.viewHeight - this.stage.worldHeight) * 0.5;
    } else {
      this.camY = clamp(this.camY, 0, maxY);
    }
  }

  private emitHud(): void {
    const broken = this.beast.parts.filter((pt) => pt.broken).length;
    this.onHudUpdate({
      phase: this.phase,
      stageIndex: this.stageIndex,
      stageTotal: STAGES.length,
      stageName: this.stage.name,
      beastName: this.beast.name,
      score: this.score,
      bestScore: this.bestScore,
      partsCollected: this.partsCollected,
      partsTarget: this.stage.targetParts,
      partsBroken: broken,
      partsTotal: this.beast.parts.length,
      stamina: Math.round(this.player.stamina),
      maxStamina: this.player.maxStamina,
      timeLeft: this.timeLeft,
      timeLimit: this.stage.timeLimit,
      extractReady: this.partsCollected >= this.stage.targetParts,
      extractProgress: this.extractProgress,
      dashReadyRatio: clamp(1 - this.player.dashCooldown / 1.25, 0, 1),
      failReason: this.failReason,
      statusBanner: this.statusBanner,
      isNewBest: this.isNewBest,
      stageBonus: this.stageBonus,
    });
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#12161f';
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      sx = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      sy = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
    }

    ctx.translate(Math.round(-this.camX + sx), Math.round(-this.camY + sy));

    // 1. Terrain
    if (this.terrainCanvas) {
      ctx.drawImage(this.terrainCanvas, 0, 0);
    }

    // 2. Extraction Transport Zone
    this.renderExtractionZone(ctx);

    // 3. Cover Obstacles
    for (const obs of this.obstacles) {
      this.renderObstacle(ctx, obs);
    }

    // 4. Loot items
    for (const item of this.loot) {
      this.renderLoot(ctx, item);
    }

    // 5. Beast & Telegraphs
    this.renderBeast(ctx);

    // 6. Escort Drones
    for (const drone of this.escorts) {
      this.renderEscort(ctx, drone);
    }

    // 7. Player Hunter
    this.renderPlayer(ctx);

    // 8. Projectiles
    for (const pr of this.projectiles) {
      this.renderProjectile(ctx, pr);
    }

    // 9. Particles & Floating Combat Text
    for (const pt of this.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const t of this.texts) {
      const alpha = clamp(t.life / t.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(14 * t.scale)}px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore();

    // 10. Screen-space overlays: Compass Arrow & Mouse Crosshair
    if (this.phase === 'playing') {
      this.renderScreenCompass(ctx);
      if (this.mouseActive) {
        this.renderCrosshair(ctx);
      }
    }
  }

  private renderExtractionZone(ctx: CanvasRenderingContext2D): void {
    const ez = this.stage.extractZone;
    const ready = this.partsCollected >= this.stage.targetParts;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 5.2);

    ctx.save();
    // Outer ring
    ctx.beginPath();
    ctx.arc(ez.x, ez.y, ez.radius, 0, Math.PI * 2);
    ctx.fillStyle = ready ? `rgba(34, 197, 94, ${0.14 + pulse * 0.1})` : 'rgba(245, 158, 11, 0.1)';
    ctx.fill();
    ctx.lineWidth = ready ? 3.5 : 2;
    ctx.setLineDash(ready ? [14, 8] : [8, 10]);
    ctx.strokeStyle = ready ? '#4ade80' : '#f59e0b';
    ctx.stroke();
    ctx.setLineDash([]);

    // Real sprite landing pad
    const padSprite = this.assets.get(ready ? 'struct_12' : 'struct_11');
    if (padSprite) {
      ctx.drawImage(padSprite, ez.x - 44, ez.y - 44, 88, 88);
    }

    // Flanking beacon pylons
    const pylon = this.assets.get(ready ? 'struct_13' : 'struct_14');
    if (pylon) {
      ctx.drawImage(pylon, ez.x - 74, ez.y - 52, 42, 42);
      ctx.drawImage(pylon, ez.x + 32, ez.y - 52, 42, 42);
    }

    // Parked Extraction Carrier
    const ship = this.assets.get('unit_dropship');
    if (ship) {
      const hoverY = ready ? Math.sin(this.elapsed * 4) * 4 : 0;
      ctx.drawImage(ship, ez.x - 28, ez.y - 84 + hoverY, 56, 56);
    }

    // Boarding progress ring
    if (ready && this.extractProgress > 0) {
      ctx.beginPath();
      ctx.arc(ez.x, ez.y, ez.radius + 9, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * this.extractProgress);
      ctx.strokeStyle = '#86efac';
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    // Label
    ctx.font = '700 13px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    const label = ready
      ? this.extractProgress > 0
        ? `登机撤离 ${Math.round(this.extractProgress * 100)}%`
        : '撤离点已开启 · 进圈登机'
      : `撤离运输点 (需 ${this.partsCollected}/${this.stage.targetParts} 零件)`;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    const w = Math.max(150, label.length * 11 + 16);
    ctx.fillRect(ez.x - w * 0.5, ez.y + ez.radius + 8, w, 24);
    ctx.fillStyle = ready ? '#86efac' : '#fde68a';
    ctx.fillText(label, ez.x, ez.y + ez.radius + 25);
    ctx.restore();
  }

  private renderObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(obs.x, obs.y + obs.radius * 0.52, obs.radius * 1.05, obs.radius * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    const img = this.assets.get(obs.spriteKey);
    if (img) {
      ctx.drawImage(img, obs.x - obs.drawSize * 0.5, obs.y - obs.drawSize * 0.5, obs.drawSize, obs.drawSize);
    }
    ctx.restore();
  }

  private renderLoot(ctx: CanvasRenderingContext2D, item: LootItem): void {
    const bob = Math.sin(item.bobPhase) * 4;
    const isPart = item.kind === 'part';
    ctx.save();
    // Beacon glow
    ctx.beginPath();
    ctx.arc(item.x, item.y, isPart ? 24 : 18, 0, Math.PI * 2);
    ctx.fillStyle = isPart ? 'rgba(250, 204, 21, 0.24)' : 'rgba(74, 222, 128, 0.22)';
    ctx.fill();
    ctx.strokeStyle = isPart ? '#facc15' : '#4ade80';
    ctx.lineWidth = 2;
    ctx.stroke();

    const img = this.assets.get(item.spriteKey);
    if (img) {
      ctx.drawImage(img, item.x - 19, item.y - 19 + bob, 38, 38);
    }

    ctx.font = '700 11px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isPart ? '#fef08a' : '#bbf7d0';
    ctx.fillText(isPart ? '零件' : '体力', item.x, item.y + 30);
    ctx.restore();
  }

  private renderBeast(ctx: CanvasRenderingContext2D): void {
    const b = this.beast;
    ctx.save();

    // Attack telegraphs on ground
    if (b.behavior === 'telegraph_charge') {
      const progress = clamp(1 - b.behaviorTimer / 0.85, 0, 1);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + progress * 0.2})`;
      ctx.fillRect(0, -b.radius * 0.8, 330, b.radius * 1.6);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(0, -b.radius * 0.8, 330, b.radius * 1.6);
      ctx.setLineDash([]);
      ctx.restore();
    } else if (b.behavior === 'telegraph_volley') {
      const progress = clamp(1 - b.behaviorTimer / 0.72, 0, 1);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 16 + progress * 34, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.4 + progress * 0.55})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (b.behavior === 'stagger') {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 14, 0, Math.PI * 2);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 18, b.radius * 1.18, b.radius * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    // Articulated Chassis using real sprites
    ctx.save();
    ctx.translate(b.x, b.y);
    const jitter = b.behavior === 'telegraph_charge' ? (Math.random() - 0.5) * 4 : 0;
    const stompScale = 1 + Math.sin(b.stompPhase) * 0.025;
    ctx.translate(jitter, 0);
    ctx.rotate(b.angle);
    ctx.scale(stompScale, stompScale);

    const flank = this.assets.get(b.flankSpriteKey);
    if (flank) {
      ctx.drawImage(flank, -46, -68, 76, 52);
      ctx.drawImage(flank, -46, 16, 76, 52);
    }

    const body = this.assets.get(b.bodySpriteKey);
    if (body) {
      ctx.drawImage(body, -58, -56, 116, 112);
    }

    if (b.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Breakable Armor Parts (rendered in world coords with crisp target rings & HP bars)
    for (const part of b.parts) {
      ctx.save();
      ctx.translate(part.worldX, part.worldY);
      if (part.broken) {
        // Scorched broken mount socket
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        // Highlight ring so player instantly knows these are breakable weak/armor zones
        const glow = 0.5 + 0.5 * Math.sin(this.elapsed * 6 + part.offsetX);
        ctx.beginPath();
        ctx.arc(0, 0, part.radius + 3, 0, Math.PI * 2);
        ctx.strokeStyle = part.hitFlash > 0 ? '#ffffff' : `rgba(251, 191, 36, ${0.55 + glow * 0.4})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.rotate(b.angle + Math.PI * 0.5);
        const sprite = this.assets.get(part.spriteKey);
        if (sprite) {
          const s = part.radius * 2.15;
          ctx.drawImage(sprite, -s * 0.5, -s * 0.5, s, s);
        }
        if (part.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.beginPath();
          ctx.arc(0, 0, part.radius * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.rotate(-(b.angle + Math.PI * 0.5));

        // Part HP bar
        const bw = 44;
        const bh = 6;
        const ratio = clamp(part.hp / part.maxHp, 0, 1);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(-bw * 0.5, -part.radius - 13, bw, bh);
        ctx.fillStyle = ratio > 0.45 ? '#f59e0b' : '#ef4444';
        ctx.fillRect(-bw * 0.5 + 1, -part.radius - 12, (bw - 2) * ratio, bh - 2);
      }
      ctx.restore();
    }

    // Beast title tag above head
    const intact = b.parts.filter((pt) => !pt.broken).length;
    ctx.font = '700 13px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    const tag = b.behavior === 'stagger' ? `${b.name} [硬直!]` : `${b.name} · 护甲 ${intact}/${b.parts.length}`;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    const tw = tag.length * 10 + 18;
    ctx.fillRect(b.x - tw * 0.5, b.y - b.radius - 36, tw, 22);
    ctx.fillStyle = intact > 0 ? '#fde68a' : '#86efac';
    ctx.fillText(tag, b.x, b.y - b.radius - 20);
    ctx.restore();
  }

  private renderEscort(ctx: CanvasRenderingContext2D, d: EscortDrone): void {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(d.angle);
    const img = this.assets.get(d.spriteKey);
    if (img) {
      ctx.drawImage(img, -24, -24, 48, 48);
    }
    if (d.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.rotate(-d.angle);

    // HP bar
    const ratio = clamp(d.hp / d.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.fillRect(-18, -28, 36, 5);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(-17, -27, 34 * ratio, 3);
    ctx.restore();
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Aim laser sight line
    ctx.save();
    ctx.rotate(p.aimAngle);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(145, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    if (p.muzzleFlash > 0) {
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(28, 0, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Blink on invulnerability
    if (p.invulnTimer > 0 && Math.floor(this.elapsed * 20) % 2 === 0 && p.dashTimer <= 0) {
      ctx.globalAlpha = 0.55;
    }

    // Subtle tactical footing ring for instant player readability
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.strokeStyle = p.dashTimer > 0 ? '#fde047' : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Real Hunter Sprite
    const img = this.assets.get('unit_player');
    if (img) {
      ctx.save();
      const flip = Math.cos(p.aimAngle) < 0 ? -1 : 1;
      ctx.scale(flip, 1);
      ctx.drawImage(img, -30, -30, 60, 60);
      ctx.restore();
    }

    if (p.hitFlash > 0) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderProjectile(ctx: CanvasRenderingContext2D, pr: Projectile): void {
    ctx.save();
    ctx.strokeStyle = pr.color;
    ctx.lineWidth = pr.fromPlayer ? 4 : 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pr.trailX, pr.trailY);
    ctx.lineTo(pr.x, pr.y);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.radius * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderScreenCompass(ctx: CanvasRenderingContext2D): void {
    const ready = this.partsCollected >= this.stage.targetParts;
    const targetX = ready ? this.stage.extractZone.x : this.beast.x;
    const targetY = ready ? this.stage.extractZone.y : this.beast.y;
    const screenX = targetX - this.camX;
    const screenY = targetY - this.camY;

    const margin = 52;
    if (
      screenX >= margin &&
      screenX <= this.viewWidth - margin &&
      screenY >= margin + 40 &&
      screenY <= this.viewHeight - margin
    ) {
      return;
    }

    const cx = this.viewWidth * 0.5;
    const cy = this.viewHeight * 0.5;
    const a = Math.atan2(screenY - cy, screenX - cx);
    const rx = this.viewWidth * 0.5 - 42;
    const ry = this.viewHeight * 0.5 - 86;
    const ix = cx + Math.cos(a) * rx;
    const iy = clamp(cy + Math.sin(a) * ry, 86, this.viewHeight - 96);
    const meters = Math.round(dist(this.player.x, this.player.y, targetX, targetY) / 10);

    ctx.save();
    ctx.translate(ix, iy);
    ctx.fillStyle = ready ? 'rgba(22, 163, 74, 0.92)' : 'rgba(217, 119, 6, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.rotate(a);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-7, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-a);

    ctx.font = '700 11px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${ready ? '撤离' : '巨兽'} ${meters}m`, 0, 35);
    ctx.restore();
  }

  private renderCrosshair(ctx: CanvasRenderingContext2D): void {
    const icon = this.assets.get('icon_target');
    ctx.save();
    ctx.globalAlpha = 0.85;
    if (icon) {
      ctx.drawImage(icon, this.mouseScreenX - 15, this.mouseScreenY - 15, 30, 30);
    }
    ctx.restore();
  }
}
