export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type FailReason = 'stamina' | 'timeout' | null;

export type AimMode = 'mouse' | 'auto' | 'touch';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Obstacle {
  id: string;
  x: number;
  y: number;
  radius: number;
  spriteKey: string;
  drawSize: number;
  destructible?: boolean;
}

export interface ArmorPartConfig {
  id: string;
  name: string;
  offsetX: number; // local offset relative to beast facing (forward = +x)
  offsetY: number; // lateral offset (+y = right)
  radius: number;
  maxHp: number;
  spriteKey: string;
  lootCount: number;
  scoreValue: number;
}

export interface ArmorPartState extends ArmorPartConfig {
  hp: number;
  broken: boolean;
  hitFlash: number;
  worldX: number;
  worldY: number;
}

export type BeastBehavior = 'stalk' | 'telegraph_charge' | 'charge' | 'telegraph_volley' | 'stagger';

export interface BeastConfig {
  name: string;
  title: string;
  x: number;
  y: number;
  radius: number;
  hullHp: number;
  moveSpeed: number;
  chargeSpeed: number;
  volleyCount: number;
  volleySpeed: number;
  attackCooldown: number;
  bodySpriteKey: string;
  flankSpriteKey: string;
  parts: ArmorPartConfig[];
}

export interface BeastState {
  name: string;
  title: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hullHp: number;
  maxHullHp: number;
  moveSpeed: number;
  chargeSpeed: number;
  volleyCount: number;
  volleySpeed: number;
  attackCooldown: number;
  bodySpriteKey: string;
  flankSpriteKey: string;
  behavior: BeastBehavior;
  behaviorTimer: number;
  attackTimer: number;
  chargeDirX: number;
  chargeDirY: number;
  hitFlash: number;
  stompPhase: number;
  parts: ArmorPartState[];
}

export interface EscortDrone {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  fireTimer: number;
  hitFlash: number;
  spriteKey: string;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  radius: number;
  stamina: number;
  maxStamina: number;
  fireCooldown: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  hitFlash: number;
  muzzleFlash: number;
  stepTimer: number;
}

export interface Projectile {
  id: number;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  color: string;
  trailX: number;
  trailY: number;
}

export interface LootItem {
  id: number;
  kind: 'part' | 'stamina';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  value: number;
  spriteKey: string;
  bobPhase: number;
  collected: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface Afterimage {
  x: number;
  y: number;
  flip: number;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface PerfStats {
  fps: number;
  avgFrameMs: number;
  maxFrameMs: number;
  longFrames: number;
  samples: number;
}

export interface GuideHint {
  step: 'break' | 'collect' | 'extract' | 'none';
  text: string;
  shortText: string;
}

export interface StageConfig {
  index: number;
  id: string;
  name: string;
  subtitle: string;
  biome: 'rustbone' | 'crystal' | 'scrapyard' | 'frostsalt';
  worldWidth: number;
  worldHeight: number;
  timeLimit: number;
  targetParts: number;
  extractDuration: number;
  playerSpawn: Vec2;
  extractZone: { x: number; y: number; radius: number };
  beast: BeastConfig;
  escortCount: number;
  escortSpriteKey: string;
  obstacles: Obstacle[];
  baseTileKeys: string[];
  pathTileKeys: string[];
  accentTileKeys: string[];
}

export interface HudSnapshot {
  phase: GamePhase;
  stageIndex: number;
  stageTotal: number;
  stageName: string;
  beastName: string;
  score: number;
  bestScore: number;
  partsCollected: number;
  partsTarget: number;
  partsBroken: number;
  partsTotal: number;
  stamina: number;
  maxStamina: number;
  timeLeft: number;
  timeLimit: number;
  extractReady: boolean;
  extractProgress: number;
  dashReadyRatio: number;
  failReason: FailReason;
  statusBanner: string;
  isNewBest: boolean;
  stageBonus: number;
  comboCount: number;
  comboMult: number;
  comboTimerRatio: number;
  guideHint: GuideHint;
  aimMode: AimMode;
  viewScale: number;
  perf: PerfStats;
}
