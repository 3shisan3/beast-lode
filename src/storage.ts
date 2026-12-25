const BEST_KEY = 'beast_lode_best_v1';
const PROGRESS_KEY = 'beast_lode_progress_v1';
const GUIDE_KEY = 'beast_lode_guide_seen_v1';
const LIVE_HINT_KEY = 'beast_lode_live_hint_off_v1';

export interface SavedProgress {
  bestScore: number;
  clearedStages: Record<string, number>; // stageId -> best score on that stage
  guideSeen: boolean;
  liveHintsDismissed: boolean;
}

export function loadProgress(): SavedProgress {
  let bestScore = 0;
  let clearedStages: Record<string, number> = {};
  let guideSeen = false;
  let liveHintsDismissed = false;

  try {
    const rawBest = localStorage.getItem(BEST_KEY);
    if (rawBest) {
      const parsed = Number.parseInt(rawBest, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        bestScore = parsed;
      }
    }
    const rawProg = localStorage.getItem(PROGRESS_KEY);
    if (rawProg) {
      const obj = JSON.parse(rawProg) as { clearedStages?: Record<string, unknown> };
      if (obj && typeof obj.clearedStages === 'object' && obj.clearedStages !== null) {
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(obj.clearedStages)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            clean[k] = Math.floor(v);
          }
        }
        clearedStages = clean;
      }
    }
    guideSeen = localStorage.getItem(GUIDE_KEY) === '1';
    liveHintsDismissed = localStorage.getItem(LIVE_HINT_KEY) === '1';
  } catch {
    // Ignore storage access errors or corrupted payloads
  }

  return { bestScore, clearedStages, guideSeen, liveHintsDismissed };
}

export function saveBestScore(score: number): number {
  const clean = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
  const current = loadProgress().bestScore;
  const next = Math.max(current, clean);
  try {
    localStorage.setItem(BEST_KEY, String(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function saveStageClear(stageId: string, score: number): SavedProgress {
  const prog = loadProgress();
  const clean = Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0;
  prog.bestScore = Math.max(prog.bestScore, clean);
  prog.clearedStages[stageId] = Math.max(prog.clearedStages[stageId] ?? 0, clean);
  try {
    localStorage.setItem(BEST_KEY, String(prog.bestScore));
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ clearedStages: prog.clearedStages }));
  } catch {
    // Ignore storage errors
  }
  return prog;
}

export function markGuideSeen(): void {
  try {
    localStorage.setItem(GUIDE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export function setLiveHintsDismissed(dismissed: boolean): void {
  try {
    localStorage.setItem(LIVE_HINT_KEY, dismissed ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
