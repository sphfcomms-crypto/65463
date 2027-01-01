import { TrackDefinition } from '../data/tracks';

export type WeatherPreset = 'dynamic' | 'clear' | 'rain' | 'storm';
export type TimeOfDayPreset = 'dynamic' | 'day' | 'sunset' | 'night';

export interface SurfaceFrictionModifiers {
  lateralGripMultiplier: number;
  brakingGripMultiplier: number;
  tractionAccelMultiplier: number;
  driftEaseMultiplier: number;
  hydroplaneFactor: number;
}

export interface WeatherEnvironmentState {
  weatherPreset: WeatherPreset;
  todPreset: TimeOfDayPreset;
  timeOfDayHours: number; // 0..24
  rainIntensity: number; // 0..1
  surfaceWetness: number; // 0..1
  puddleCoverage: number; // 0..1
  fogDensity: number;
  fogColorHex: string;
  skyTopHex: string;
  skyMidHex: string;
  skyHorizonHex: string;
  sunDirection: [number, number, number];
  sunColorHex: string;
  sunIntensity: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  asphaltRoughness: number;
  asphaltMetalness: number;
  nightLightsIntensity: number; // 0..1
  gripPct: number; // 75..100
  conditionLabel: string;
  todLabel: string;
  friction: SurfaceFrictionModifiers;
}

export const DRY_SURFACE_FRICTION: SurfaceFrictionModifiers = {
  lateralGripMultiplier: 1,
  brakingGripMultiplier: 1,
  tractionAccelMultiplier: 1,
  driftEaseMultiplier: 1,
  hydroplaneFactor: 0,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${((1 << 24) | (cr << 16) | (cg << 8) | cb).toString(16).slice(1)}`;
}

export function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const k = clamp01(t);
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

interface TodPalette {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  nightFactor: number;
}

const DAY_PALETTE: TodPalette = {
  skyTop: '#144b8f',
  skyMid: '#4f88c2',
  skyHorizon: '#cfe6ff',
  fogColor: '#c4d6e8',
  sunColor: '#fff4dc',
  sunIntensity: 3.25,
  hemiSky: '#98cbff',
  hemiGround: '#595046',
  hemiIntensity: 0.98,
  nightFactor: 0.0,
};

const SUNSET_PALETTE: TodPalette = {
  skyTop: '#152754',
  skyMid: '#6b4770',
  skyHorizon: '#ff9654',
  fogColor: '#c98e78',
  sunColor: '#ff9e58',
  sunIntensity: 2.65,
  hemiSky: '#c7889d',
  hemiGround: '#42313b',
  hemiIntensity: 0.86,
  nightFactor: 0.45,
};

const NIGHT_PALETTE: TodPalette = {
  skyTop: '#050814',
  skyMid: '#0f162e',
  skyHorizon: '#232448',
  fogColor: '#11162a',
  sunColor: '#7ea8ff',
  sunIntensity: 1.35,
  hemiSky: '#3b4e8a',
  hemiGround: '#111320',
  hemiIntensity: 0.72,
  nightFactor: 1.0,
};

function blendPalettes(a: TodPalette, b: TodPalette, t: number): TodPalette {
  const k = clamp01(t);
  return {
    skyTop: lerpHexColor(a.skyTop, b.skyTop, k),
    skyMid: lerpHexColor(a.skyMid, b.skyMid, k),
    skyHorizon: lerpHexColor(a.skyHorizon, b.skyHorizon, k),
    fogColor: lerpHexColor(a.fogColor, b.fogColor, k),
    sunColor: lerpHexColor(a.sunColor, b.sunColor, k),
    sunIntensity: a.sunIntensity + (b.sunIntensity - a.sunIntensity) * k,
    hemiSky: lerpHexColor(a.hemiSky, b.hemiSky, k),
    hemiGround: lerpHexColor(a.hemiGround, b.hemiGround, k),
    hemiIntensity: a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * k,
    nightFactor: a.nightFactor + (b.nightFactor - a.nightFactor) * k,
  };
}

function sampleTodPalette(hours: number, track: TrackDefinition): TodPalette {
  const h = ((hours % 24) + 24) % 24;
  // Blend track's signature horizon warmth into day/sunset for artistic continuity
  const trackDay: TodPalette =
    track.id === 'tokyo'
      ? {
          ...DAY_PALETTE,
          skyTop: '#163c78',
          skyMid: '#4876ad',
          skyHorizon: '#b9d8f4',
        }
      : {
          ...DAY_PALETTE,
          skyTop: track.theme.skyTop,
          skyMid: track.theme.skyMid,
          skyHorizon: lerpHexColor(track.theme.skyHorizon, '#d8ecff', 0.45),
          fogColor: track.theme.fogColor,
        };

  const trackNight: TodPalette =
    track.id === 'tokyo'
      ? {
          ...NIGHT_PALETTE,
          skyMid: track.theme.skyMid,
          skyHorizon: track.theme.skyHorizon,
          fogColor: track.theme.fogColor,
          sunColor: '#ff66c4',
          sunIntensity: 1.9,
        }
      : NIGHT_PALETTE;

  if (h >= 8 && h < 16.5) {
    return trackDay;
  }
  if (h >= 16.5 && h < 19.5) {
    return blendPalettes(trackDay, SUNSET_PALETTE, (h - 16.5) / 3.0);
  }
  if (h >= 19.5 && h < 21.5) {
    return blendPalettes(SUNSET_PALETTE, trackNight, (h - 19.5) / 2.0);
  }
  if (h >= 5.0 && h < 6.5) {
    return blendPalettes(trackNight, SUNSET_PALETTE, (h - 5.0) / 1.5);
  }
  if (h >= 6.5 && h < 8.0) {
    return blendPalettes(SUNSET_PALETTE, trackDay, (h - 6.5) / 1.5);
  }
  return trackNight;
}

function getDefaultStartHour(track: TrackDefinition, todPreset: TimeOfDayPreset): number {
  if (todPreset === 'day') return 13.5;
  if (todPreset === 'sunset') return 18.2;
  if (todPreset === 'night') return 22.5;
  // Dynamic preset starts at each track's iconic golden/dusk window and shifts noticeably mid-race
  if (track.id === 'riviera') return 16.2; // Late afternoon -> fiery Mediterranean sunset -> dusk
  if (track.id === 'glacier') return 15.6; // Crisp alpine afternoon -> alpenglow dusk
  return 18.4; // Neon twilight -> deep midnight Tokyo Bay
}

export function computeSurfaceFriction(
  surfaceWetness: number,
  puddleCoverage: number,
  trackDistanceS = 0
): SurfaceFrictionModifiers {
  const wet = clamp01(surfaceWetness);
  // Deterministic localized standing-water puddle pockets along the road ribbon
  const puddleWave =
    0.5 + 0.5 * Math.sin(trackDistanceS * 0.055) * Math.cos(trackDistanceS * 0.023 + 0.8);
  const inPuddlePocket = puddleCoverage > 0.25 && puddleWave > 0.68;
  const hydroplaneFactor = inPuddlePocket ? clamp01((puddleCoverage - 0.2) * 0.85) : 0;

  const lateralGripMultiplier = Math.max(
    0.72,
    1.0 - wet * 0.21 - hydroplaneFactor * 0.07
  );
  const brakingGripMultiplier = Math.max(
    0.75,
    1.0 - wet * 0.19 - hydroplaneFactor * 0.06
  );
  const tractionAccelMultiplier = Math.max(
    0.84,
    1.0 - wet * 0.12 - hydroplaneFactor * 0.04
  );
  const driftEaseMultiplier = 1.0 + wet * 0.24 + hydroplaneFactor * 0.08;

  return {
    lateralGripMultiplier,
    brakingGripMultiplier,
    tractionAccelMultiplier,
    driftEaseMultiplier,
    hydroplaneFactor,
  };
}

export class DynamicWeatherController {
  readonly track: TrackDefinition;
  private weatherPreset: WeatherPreset;
  private todPreset: TimeOfDayPreset;
  private currentHours: number;
  private rainIntensity: number;
  private surfaceWetness: number;
  private elapsedSec = 0;

  constructor(
    track: TrackDefinition,
    weatherPreset: WeatherPreset = 'dynamic',
    todPreset: TimeOfDayPreset = 'dynamic'
  ) {
    this.track = track;
    this.weatherPreset = weatherPreset;
    this.todPreset = todPreset;
    this.currentHours = getDefaultStartHour(track, todPreset);

    if (weatherPreset === 'clear') {
      this.rainIntensity = 0;
      this.surfaceWetness = 0;
    } else if (weatherPreset === 'rain') {
      this.rainIntensity = 0.56;
      this.surfaceWetness = 0.72;
    } else if (weatherPreset === 'storm') {
      this.rainIntensity = 0.96;
      this.surfaceWetness = 0.95;
    } else {
      // Dynamic starts damp/misty or brewing front so rain & puddles roll in dramatically during the sprint
      this.rainIntensity = track.id === 'tokyo' ? 0.35 : 0.18;
      this.surfaceWetness = track.id === 'tokyo' ? 0.45 : 0.24;
    }
  }

  setPresets(weatherPreset: WeatherPreset, todPreset: TimeOfDayPreset): void {
    this.weatherPreset = weatherPreset;
    this.todPreset = todPreset;
    this.currentHours = getDefaultStartHour(this.track, todPreset);
    if (weatherPreset === 'clear') {
      this.rainIntensity = 0;
      this.surfaceWetness = 0;
    } else if (weatherPreset === 'rain') {
      this.rainIntensity = 0.56;
      this.surfaceWetness = Math.max(this.surfaceWetness, 0.72);
    } else if (weatherPreset === 'storm') {
      this.rainIntensity = 0.96;
      this.surfaceWetness = Math.max(this.surfaceWetness, 0.95);
    }
  }

  step(dt: number, raceProgressRatio = 0): WeatherEnvironmentState {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.elapsedSec += safeDt;

    // 1. Advance Time of Day
    if (this.todPreset === 'dynamic') {
      // ~0.135 hours per second => ~4.3 hours shift across a 32-second sprint race!
      this.currentHours = (this.currentHours + safeDt * 0.135) % 24;
    } else {
      this.currentHours = getDefaultStartHour(this.track, this.todPreset);
    }

    // 2. Advance Weather Front & Rain Intensity
    let targetRain = 0;
    if (this.weatherPreset === 'clear') {
      targetRain = 0;
    } else if (this.weatherPreset === 'rain') {
      targetRain = 0.55 + Math.sin(this.elapsedSec * 0.45) * 0.12;
    } else if (this.weatherPreset === 'storm') {
      targetRain = 0.92 + Math.sin(this.elapsedSec * 0.7) * 0.08;
    } else {
      // Dynamic weather squall: builds into a heavy rainstorm mid-race, with shifting intensity waves
      const frontWave =
        Math.sin(raceProgressRatio * Math.PI * 1.15 + this.elapsedSec * 0.11) * 0.62 +
        0.32 * Math.sin(this.elapsedSec * 0.28 + 0.6);
      targetRain = clamp01(0.22 + frontWave);
    }

    const rainRate = targetRain > this.rainIntensity ? 0.45 : 0.28;
    this.rainIntensity += (targetRain - this.rainIntensity) * Math.min(1, rainRate * safeDt + 0.02);
    this.rainIntensity = clamp01(this.rainIntensity);

    // 3. Accumulate / Evaporate Road Surface Wetness
    if (this.weatherPreset === 'clear') {
      this.surfaceWetness = Math.max(0, this.surfaceWetness - safeDt * 0.25);
    } else if (this.rainIntensity > 0.08) {
      const wetTarget = Math.min(1, 0.25 + this.rainIntensity * 0.82);
      this.surfaceWetness += (wetTarget - this.surfaceWetness) * Math.min(1, safeDt * 0.38);
    } else {
      // Road stays slick and wet for a while even after rain eases
      this.surfaceWetness = Math.max(0, this.surfaceWetness - safeDt * 0.06);
    }
    this.surfaceWetness = clamp01(this.surfaceWetness);

    return this.getSnapshot(raceProgressRatio * this.track.distanceKm * 1000);
  }

  getSnapshot(trackDistanceS = 0): WeatherEnvironmentState {
    const pal = sampleTodPalette(this.currentHours, this.track);
    const stormDarken = this.rainIntensity * 0.58;
    const stormFogGrey = lerpHexColor('#6c7a8c', '#182030', pal.nightFactor);

    const skyTopHex = lerpHexColor(pal.skyTop, '#1c2430', stormDarken);
    const skyMidHex = lerpHexColor(pal.skyMid, '#394554', stormDarken * 1.05);
    const skyHorizonHex = lerpHexColor(pal.skyHorizon, thestormFogBlend(pal.skyHorizon, pal.nightFactor), stormDarken * 1.1);

    // Shifting atmospheric fog: thickens during rain squalls, dawn/dusk mist banks, and alpine/harbor gusts
    const fogWave = 1 + Math.sin(this.elapsedSec * 0.32) * 0.16;
    const baseFog = this.track.theme.fogDensity;
    const rainFogBoost = this.rainIntensity * 0.00145 + this.surfaceWetness * 0.00035;
    const fogDensity = Math.min(0.0032, (baseFog + rainFogBoost) * fogWave);
    const fogColorHex = lerpHexColor(pal.fogColor, stormFogGrey, clamp01(stormDarken * 1.15));

    // Solar / Lunar directional elevation & azimuth from timeOfDayHours
    const dayAngle = ((this.currentHours - 6) / 12) * Math.PI; // 6am=0, 12pm=pi/2, 6pm=pi
    const sunElev = Math.sin(dayAngle);
    const isDaylight = sunElev >= -0.08;
    const elevY = isDaylight ? Math.max(0.16, sunElev * 0.85) : 0.36;
    const azimX = Math.cos(dayAngle) * 0.78;
    const azimZ = -0.58;
    const len = Math.hypot(azimX, elevY, azimZ) || 1;
    const sunDirection: [number, number, number] = [azimX / len, elevY / len, azimZ / len];

    const sunIntensity = Math.max(0.85, pal.sunIntensity * (1 - stormDarken * 0.48));
    const hemiIntensity = Math.max(0.55, pal.hemiIntensity * (1 - stormDarken * 0.25));

    const puddleCoverage = smoothstep(0.14, 0.86, this.surfaceWetness);

    // Wet asphalt becomes glossy mirror-like PBR surface with lower roughness & higher specular metalness
    const dryRough = this.track.theme.asphaltRoughness;
    const asphaltRoughness = Math.max(0.07, dryRough * (1 - this.surfaceWetness * 0.82));
    const asphaltMetalness = Math.min(
      0.46,
      this.track.theme.asphaltMetalness + this.surfaceWetness * 0.32
    );

    const nightLightsIntensity = clamp01(pal.nightFactor + this.rainIntensity * 0.42);
    const friction = computeSurfaceFriction(this.surfaceWetness, puddleCoverage, trackDistanceS);
    const gripPct = Math.round(friction.lateralGripMultiplier * 100);

    const h = ((this.currentHours % 24) + 24) % 24;
    const todLabel =
      h >= 6.5 && h < 16.5 ? 'DAY' : h >= 16.5 && h < 20.0 ? 'SUNSET' : h >= 5.0 && h < 6.5 ? 'DAWN' : 'NIGHT';

    const weatherWord =
      this.rainIntensity >= 0.72
        ? 'STORM'
        : this.rainIntensity >= 0.22
          ? 'RAIN'
          : this.surfaceWetness >= 0.3
            ? 'DAMP'
            : 'CLEAR';

    const conditionLabel = `${todLabel} · ${weatherWord}`;

    return {
      weatherPreset: this.weatherPreset,
      todPreset: this.todPreset,
      timeOfDayHours: this.currentHours,
      rainIntensity: this.rainIntensity,
      surfaceWetness: this.surfaceWetness,
      puddleCoverage,
      fogDensity,
      fogColorHex,
      skyTopHex,
      skyMidHex,
      skyHorizonHex,
      sunDirection,
      sunColorHex: lerpHexColor(pal.sunColor, '#9fb4cc', stormDarken * 0.65),
      sunIntensity,
      hemiSkyHex: lerpHexColor(pal.hemiSky, '#5d6e82', stormDarken * 0.6),
      hemiGroundHex: pal.hemiGround,
      hemiIntensity,
      asphaltRoughness,
      asphaltMetalness,
      nightLightsIntensity,
      gripPct,
      conditionLabel,
      todLabel,
      friction,
    };
  }
}

function thestormFogBlend(horizonHex: string, nightFactor: number): string {
  return lerpHexColor(horizonHex, nightFactor > 0.5 ? '#1a2234' : '#6f7d8f', 0.75);
}
