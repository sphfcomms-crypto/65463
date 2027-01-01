import { TrackId } from './tracks';
import { UpgradeKey } from './car';
import { TimeOfDayPreset, WeatherPreset } from '../simulation/weatherSystem';

export type ScreenView = 'grid' | 'garage' | 'tuning' | 'events' | 'race' | 'results';

export interface HudTelemetrySnapshot {
  position: number;
  totalRacers: number;
  progressPct: number;
  nitroPct: number;
  elapsedMs: number;
  speedKmh: number;
  gear: number;
  rpmNormalized: number;
  playerMinimapPos?: [number, number];
  playerMinimapAngleDeg?: number;
  minimapOpponents?: Array<[number, number]>;
  opponentMarkers: Array<{ rank: number; x: number; y: number }>;
  conditionLabel?: string;
  gripPct?: number;
  ghostMode?: 'off' | 'rec' | 'replay';
  ghostDeltaText?: string;
  ghostAhead?: boolean;
  ghostMinimapPos?: [number, number] | null;
  ghostMarker?: { x: number; y: number } | null;
}

export interface RaceResultsSnapshot {
  trackId: TrackId;
  place: number;
  isPersonalBest: boolean;
  raceTimeMs: number;
  topSpeedKmh: number;
  rewardCr: number;
  rewardXp: number;
  ghostSaved?: boolean;
}

export interface ReviewShotSpec {
  shot: string;
  view: ScreenView;
  trackId: TrackId;
  selectedUpgrade: UpgradeKey;
  hudValues?: HudTelemetrySnapshot;
  resultsValues?: RaceResultsSnapshot;
}

export const SHARED_REVIEW_HUD: HudTelemetrySnapshot = {
  position: 3,
  totalRacers: 3,
  progressPct: 42,
  nitroPct: 82,
  elapsedMs: 13642, // 00:13.642
  speedKmh: 286,
  gear: 6,
  rpmNormalized: 0.79,
  opponentMarkers: [
    { rank: 2, x: 805, y: 398 },
    { rank: 1, x: 1100, y: 382 },
  ],
};

export const REVIEW_SHOTS: Record<string, ReviewShotSpec> = {
  '01': {
    shot: '01',
    view: 'garage',
    trackId: 'riviera',
    selectedUpgrade: 'engine',
  },
  '02': {
    shot: '02',
    view: 'tuning',
    trackId: 'riviera',
    selectedUpgrade: 'engine',
  },
  '03': {
    shot: '03',
    view: 'events',
    trackId: 'riviera',
    selectedUpgrade: 'engine',
  },
  '04': {
    shot: '04',
    view: 'events',
    trackId: 'glacier',
    selectedUpgrade: 'engine',
  },
  '05': {
    shot: '05',
    view: 'events',
    trackId: 'tokyo',
    selectedUpgrade: 'engine',
  },
  '06': {
    shot: '06',
    view: 'race',
    trackId: 'riviera',
    selectedUpgrade: 'engine',
    hudValues: SHARED_REVIEW_HUD,
  },
  '07': {
    shot: '07',
    view: 'race',
    trackId: 'glacier',
    selectedUpgrade: 'engine',
    hudValues: SHARED_REVIEW_HUD,
  },
  '08': {
    shot: '08',
    view: 'race',
    trackId: 'tokyo',
    selectedUpgrade: 'engine',
    hudValues: SHARED_REVIEW_HUD,
  },
  '09': {
    shot: '09',
    view: 'results',
    trackId: 'riviera',
    selectedUpgrade: 'engine',
    resultsValues: {
      trackId: 'riviera',
      place: 1,
      isPersonalBest: true,
      raceTimeMs: 28616, // 00:28.616
      topSpeedKmh: 368,
      rewardCr: 8500,
      rewardXp: 350,
    },
  },
};

export function parseUrlLaunchParams(search: string): {
  reviewShot: ReviewShotSpec | null;
  autostart: boolean;
  trackOverride: TrackId | null;
  weatherOverride: WeatherPreset | null;
  todOverride: TimeOfDayPreset | null;
} {
  const params = new URLSearchParams(search);
  const rawShot = params.get('shot');
  const normalized = rawShot ? rawShot.padStart(2, '0') : '';
  const reviewShot = normalized && REVIEW_SHOTS[normalized] ? REVIEW_SHOTS[normalized] : null;
  const autostart = params.get('autostart') === '1' || params.get('autostart') === 'true';
  const rawTrack = params.get('track');
  const trackOverride: TrackId | null =
    rawTrack === 'riviera' || rawTrack === 'glacier' || rawTrack === 'tokyo' ? rawTrack : null;

  const rawWeather = params.get('weather');
  const weatherOverride: WeatherPreset | null =
    rawWeather === 'dynamic' || rawWeather === 'clear' || rawWeather === 'rain' || rawWeather === 'storm'
      ? rawWeather
      : null;

  const rawTod = params.get('tod');
  const todOverride: TimeOfDayPreset | null =
    rawTod === 'dynamic' || rawTod === 'day' || rawTod === 'sunset' || rawTod === 'night'
      ? rawTod
      : null;

  return { reviewShot, autostart, trackOverride, weatherOverride, todOverride };
}
