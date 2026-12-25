import type { AudioHook } from './engine';

const MUTE_KEY = 'beast_lode_muted_v1';

interface SfxSpec {
  src: string;
  volume: number;
  cooldownMs: number;
  pitchJitter?: number;
}

const SFX_MANIFEST: Record<string, SfxSpec> = {
  shot_rifle: { src: './assets/sfx/shot_rifle.wav', volume: 0.28, cooldownMs: 55, pitchJitter: 0.08 },
  shot_heavy: { src: './assets/sfx/shot_heavy.wav', volume: 0.34, cooldownMs: 90, pitchJitter: 0.06 },
  armor_hit: { src: './assets/sfx/armor_hit.wav', volume: 0.35, cooldownMs: 65, pitchJitter: 0.1 },
  metal_clink: { src: './assets/sfx/metal_clink.ogg', volume: 0.32, cooldownMs: 80, pitchJitter: 0.12 },
  part_break: { src: './assets/sfx/part_break.wav', volume: 0.52, cooldownMs: 120, pitchJitter: 0.05 },
  beast_blast: { src: './assets/sfx/beast_blast.wav', volume: 0.56, cooldownMs: 180, pitchJitter: 0.04 },
  beast_cannon: { src: './assets/sfx/beast_cannon.wav', volume: 0.42, cooldownMs: 160, pitchJitter: 0.06 },
  pickup_part: { src: './assets/sfx/pickup_part.wav', volume: 0.48, cooldownMs: 70, pitchJitter: 0.06 },
  loot_chime: { src: './assets/sfx/loot_chime.ogg', volume: 0.45, cooldownMs: 80, pitchJitter: 0.05 },
  player_hit: { src: './assets/sfx/player_hit.wav', volume: 0.52, cooldownMs: 150, pitchJitter: 0.04 },
  dash_whoosh: { src: './assets/sfx/dash_whoosh.ogg', volume: 0.42, cooldownMs: 120, pitchJitter: 0.08 },
  step_01: { src: './assets/sfx/step_01.ogg', volume: 0.16, cooldownMs: 220, pitchJitter: 0.12 },
  extract_ready: { src: './assets/sfx/extract_ready.wav', volume: 0.55, cooldownMs: 300 },
  extract_win: { src: './assets/sfx/extract_win.wav', volume: 0.58, cooldownMs: 400 },
  mission_fail: { src: './assets/sfx/mission_fail.wav', volume: 0.54, cooldownMs: 400 },
  low_alert: { src: './assets/sfx/low_alert.wav', volume: 0.38, cooldownMs: 600 },
  pause_in: { src: './assets/sfx/pause_in.wav', volume: 0.36, cooldownMs: 100 },
  pause_out: { src: './assets/sfx/pause_out.wav', volume: 0.36, cooldownMs: 100 },
  ui_click: { src: './assets/sfx/ui_click.ogg', volume: 0.36, cooldownMs: 60 },
  ui_confirm: { src: './assets/sfx/ui_confirm.ogg', volume: 0.42, cooldownMs: 80 },
  ui_error: { src: './assets/sfx/ui_error.ogg', volume: 0.4, cooldownMs: 100 },
};

export class SfxBank implements AudioHook {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadingStarted = false;
  private lastPlayed = new Map<string, number>();
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      localStorage.setItem(MUTE_KEY, mute ? '1' : '0');
    } catch {
      // Ignore storage restrictions
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.unlock();
      this.play('ui_click');
    }
    return this.muted;
  }

  public unlock(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll();
    }
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(SFX_MANIFEST);
    await Promise.all(
      entries.map(async ([key, spec]) => {
        if (!this.ctx) return;
        try {
          const resp = await fetch(spec.src);
          if (!resp.ok) return;
          const raw = await resp.arrayBuffer();
          const decoded = await this.ctx.decodeAudioData(raw.slice(0));
          this.buffers.set(key, decoded);
        } catch {
          // Gracefully skip undecodable codec in headless environments
        }
      })
    );
  }

  public play(name: string): void {
    if (this.muted) return;
    const spec = SFX_MANIFEST[name];
    if (!spec) return;

    const now = performance.now();
    const prev = this.lastPlayed.get(name) ?? 0;
    if (now - prev < spec.cooldownMs) return;
    this.lastPlayed.set(name, now);

    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state !== 'running') return;

    const buf = this.buffers.get(name);
    if (!buf) return;

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      if (spec.pitchJitter) {
        src.playbackRate.value = 1 + (Math.random() - 0.5) * 2 * spec.pitchJitter;
      }
      const gain = this.ctx.createGain();
      gain.gain.value = spec.volume;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // Ignore playback errors during page transitions
    }
  }
}
