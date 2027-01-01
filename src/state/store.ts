import { TrackId } from '../data/tracks';
import { getUpgradeCost, UpgradeKey, UpgradeLevels } from '../data/car';
import {
  deserializeGhostReplay,
  GhostReplayData,
  serializeGhostReplay,
} from '../simulation/ghostSystem';
import { TimeOfDayPreset, WeatherPreset } from '../simulation/weatherSystem';

export type UnitSystem = 'metric' | 'imperial';
export type GraphicsTier = 'ultra' | 'high' | 'medium';

export interface PlayerSettings {
  units: UnitSystem;
  reducedMotion: boolean;
  graphicsQuality: GraphicsTier;
  audioEnabled: boolean;
  weatherPreset: WeatherPreset;
  todPreset: TimeOfDayPreset;
  ghostEnabled: boolean;
}

export interface SaveState {
  credits: number;
  level: number;
  xp: number;
  upgrades: UpgradeLevels;
  bestTimesMs: Partial<Record<TrackId, number>>;
  ghostTimesMs: Partial<Record<TrackId, number>>;
  completedTracks: Partial<Record<TrackId, boolean>>;
  settings: PlayerSettings;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

const STORAGE_KEY = 'rushline.save.v1';
const GHOST_KEY_PREFIX = 'rushline.ghost.v2.';
const XP_PER_LEVEL = 1000;

export const DEFAULT_SAVE_STATE: SaveState = {
  credits: 128450,
  level: 12,
  xp: 640, // ~64% underline progress matching LV 12 header bar
  upgrades: {
    engine: 1,
    gearbox: 1,
    tires: 1,
    nitro: 1,
  },
  bestTimesMs: {},
  ghostTimesMs: {},
  completedTracks: {},
  settings: {
    units: 'metric',
    reducedMotion: false,
    graphicsQuality: 'ultra',
    audioEnabled: true,
    weatherPreset: 'dynamic',
    todPreset: 'dynamic',
    ghostEnabled: true,
  },
};

function cloneSave(src: SaveState): SaveState {
  return {
    credits: src.credits,
    level: src.level,
    xp: src.xp,
    upgrades: { ...src.upgrades },
    bestTimesMs: { ...src.bestTimesMs },
    ghostTimesMs: { ...src.ghostTimesMs },
    completedTracks: { ...src.completedTracks },
    settings: { ...src.settings },
  };
}

export class GameStore {
  private state: SaveState;
  private readonly persistEnabled: boolean;
  private readonly storage: StorageLike | null;
  private readonly ghostCache = new Map<TrackId, GhostReplayData>();
  private listeners: Array<(s: SaveState) => void> = [];

  constructor(persistEnabled = true, customStorage?: StorageLike | null) {
    this.persistEnabled = persistEnabled;
    this.storage =
      customStorage !== undefined
        ? customStorage
        : typeof window !== 'undefined' && window.localStorage
          ? window.localStorage
          : null;
    this.state = persistEnabled ? this.load() : cloneSave(DEFAULT_SAVE_STATE);
  }

  private load(): SaveState {
    try {
      if (!this.storage) return cloneSave(DEFAULT_SAVE_STATE);
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return cloneSave(DEFAULT_SAVE_STATE);
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      return {
        credits: typeof parsed.credits === 'number' ? parsed.credits : DEFAULT_SAVE_STATE.credits,
        level: typeof parsed.level === 'number' ? parsed.level : DEFAULT_SAVE_STATE.level,
        xp: typeof parsed.xp === 'number' ? parsed.xp : DEFAULT_SAVE_STATE.xp,
        upgrades: {
          ...DEFAULT_SAVE_STATE.upgrades,
          ...(parsed.upgrades ?? {}),
        },
        bestTimesMs: { ...(parsed.bestTimesMs ?? {}) },
        ghostTimesMs: { ...(parsed.ghostTimesMs ?? {}) },
        completedTracks: { ...(parsed.completedTracks ?? {}) },
        settings: {
          ...DEFAULT_SAVE_STATE.settings,
          ...(parsed.settings ?? {}),
        },
      };
    } catch {
      return cloneSave(DEFAULT_SAVE_STATE);
    }
  }

  private save(): void {
    if (!this.persistEnabled || !this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors in restricted WebViews
    }
  }

  getState(): SaveState {
    return this.state;
  }

  subscribe(fn: (s: SaveState) => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private emit(): void {
    this.save();
    for (const fn of this.listeners) fn(this.state);
  }

  getGhostReplay(trackId: TrackId): GhostReplayData | null {
    const cached = this.ghostCache.get(trackId);
    if (cached) return cached;
    if (!this.persistEnabled || !this.storage) return null;
    try {
      const raw = this.storage.getItem(`${GHOST_KEY_PREFIX}${trackId}`);
      const loaded = deserializeGhostReplay(raw);
      if (loaded) {
        this.ghostCache.set(trackId, loaded);
      }
      return loaded;
    } catch {
      return null;
    }
  }

  private shouldReplaceGhost(existing: GhostReplayData | null, candidate: GhostReplayData): boolean {
    if (!existing) return true;
    if (existing.completeRun && !candidate.completeRun) return false;
    if (!existing.completeRun && candidate.completeRun) return true;
    if (!existing.completeRun && !candidate.completeRun) {
      const exDist = existing.frames[existing.frames.length - 1]?.trackDistanceS ?? 0;
      const candDist = candidate.frames[candidate.frames.length - 1]?.trackDistanceS ?? 0;
      return candDist >= exDist;
    }
    return candidate.finishTimeMs <= existing.finishTimeMs;
  }

  saveGhostReplay(trackId: TrackId, replay: GhostReplayData | null): boolean {
    if (!replay || replay.frames.length < 2) return false;
    const existing = this.getGhostReplay(trackId);
    if (!this.shouldReplaceGhost(existing, replay)) {
      return false;
    }

    this.ghostCache.set(trackId, replay);
    if (this.persistEnabled && this.storage) {
      try {
        this.storage.setItem(`${GHOST_KEY_PREFIX}${trackId}`, serializeGhostReplay(replay));
      } catch {
        // Ignore storage quota warnings
      }
    }

    if (replay.completeRun) {
      this.state = {
        ...this.state,
        ghostTimesMs: {
          ...this.state.ghostTimesMs,
          [trackId]: replay.finishTimeMs,
        },
      };
    }
    this.emit();
    return true;
  }

  installUpgrade(key: UpgradeKey): boolean {
    const curStage = this.state.upgrades[key];
    const cost = getUpgradeCost(key, curStage);
    if (cost === null || this.state.credits < cost) return false;

    this.state = {
      ...this.state,
      credits: this.state.credits - cost,
      upgrades: {
        ...this.state.upgrades,
        [key]: curStage + 1,
      },
    };
    this.emit();
    return true;
  }

  recordRaceFinish(
    trackId: TrackId,
    elapsedMs: number,
    baseRewardCr: number,
    baseRewardXp: number,
    place: number,
    recordedGhost?: GhostReplayData | null
  ): { grantedCr: number; grantedXp: number; isPersonalBest: boolean; ghostSaved: boolean } {
    const podiumScale = place === 1 ? 1 : place === 2 ? 0.7 : 0.45;
    const grantedCr = Math.round((baseRewardCr * podiumScale) / 50) * 50;
    const grantedXp = Math.round((baseRewardXp * podiumScale) / 5) * 5;

    const prevBest = this.state.bestTimesMs[trackId];
    const isPersonalBest = prevBest === undefined || elapsedMs < prevBest;

    let totalXp = this.state.xp + grantedXp;
    let nextLevel = this.state.level;
    while (totalXp >= XP_PER_LEVEL) {
      totalXp -= XP_PER_LEVEL;
      nextLevel += 1;
    }

    let ghostSaved = false;
    const nextGhostTimes = { ...this.state.ghostTimesMs };
    if (recordedGhost && recordedGhost.frames.length >= 2) {
      const existingGhost = this.getGhostReplay(trackId);
      if (this.shouldReplaceGhost(existingGhost, recordedGhost)) {
        this.ghostCache.set(trackId, recordedGhost);
        if (this.persistEnabled && this.storage) {
          try {
            this.storage.setItem(
              `${GHOST_KEY_PREFIX}${trackId}`,
              serializeGhostReplay(recordedGhost)
            );
          } catch {
            // Ignore quota warning
          }
        }
        if (recordedGhost.completeRun) {
          nextGhostTimes[trackId] = recordedGhost.finishTimeMs;
        }
        ghostSaved = true;
      }
    }

    this.state = {
      ...this.state,
      credits: this.state.credits + grantedCr,
      level: nextLevel,
      xp: totalXp,
      bestTimesMs: {
        ...this.state.bestTimesMs,
        [trackId]: isPersonalBest ? elapsedMs : prevBest,
      },
      ghostTimesMs: nextGhostTimes,
      completedTracks: {
        ...this.state.completedTracks,
        [trackId]: place === 1 ? true : Boolean(this.state.completedTracks[trackId]),
      },
    };
    this.emit();
    return { grantedCr, grantedXp, isPersonalBest, ghostSaved };
  }

  updateSettings(patch: Partial<PlayerSettings>): void {
    this.state = {
      ...this.state,
      settings: {
        ...this.state.settings,
        ...patch,
      },
    };
    this.emit();
  }

  resetProgress(): void {
    this.ghostCache.clear();
    if (this.persistEnabled && this.storage) {
      const trackIds: TrackId[] = ['riviera', 'glacier', 'tokyo'];
      for (const tid of trackIds) {
        try {
          if (typeof this.storage.removeItem === 'function') {
            this.storage.removeItem(`${GHOST_KEY_PREFIX}${tid}`);
          } else {
            this.storage.setItem(`${GHOST_KEY_PREFIX}${tid}`, '');
          }
        } catch {
          // Ignore storage removal errors
        }
      }
    }
    this.state = cloneSave(DEFAULT_SAVE_STATE);
    this.emit();
  }

  getLevelProgressRatio(): number {
    return Math.min(1, Math.max(0.08, this.state.xp / XP_PER_LEVEL));
  }
}

export function formatSpeed(kmh: number, units: UnitSystem): { value: number; unit: string } {
  if (units === 'imperial') {
    return { value: Math.round(kmh * 0.621371), unit: 'MPH' };
  }
  return { value: Math.round(kmh), unit: 'KM/H' };
}

export function formatDistance(km: number, units: UnitSystem): string {
  if (units === 'imperial') {
    return `${(km * 0.621371).toFixed(2)} MI`;
  }
  return `${km.toFixed(2)} KM`;
}

export function formatRaceClock(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(
    millis
  ).padStart(3, '0')}`;
}

export function formatShortBest(ms: number | undefined): string {
  if (ms === undefined) return '--:--.--';
  const clamped = Math.max(0, Math.round(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(
    hundredths
  ).padStart(2, '0')}`;
}
