import { TrackId, Vec3Tuple } from '../data/tracks';
import { VehicleInput, VehicleState } from './vehiclePhysics';

export interface RecordedGhostInputs {
  throttle: number;
  brake: number;
  steer: number;
  nitro: boolean;
  drift: boolean;
}

export interface GhostKeyframe {
  tMs: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  trackDistanceS: number;
  speedKmh: number;
  wheelSpin: number;
  wheelSteer: number;
  inputs: RecordedGhostInputs;
}

export interface GhostReplayData {
  version: 1;
  trackId: TrackId;
  finishTimeMs: number;
  topSpeedKmh: number;
  carPi: number;
  completeRun: boolean;
  recordedAtIso: string;
  frames: GhostKeyframe[];
}

export interface GhostPoseSample {
  active: boolean;
  finished: boolean;
  position: Vec3Tuple;
  yaw: number;
  pitch: number;
  roll: number;
  trackDistanceS: number;
  progressRatio: number;
  speedKmh: number;
  wheelSpin: number;
  wheelSteer: number;
  inputs: RecordedGhostInputs;
  fadeAlpha: number; // 0..1 fade near end of replay
}

function roundN(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

function lerpAngleRadians(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Records player 3D world pose, wheel articulation, and driving inputs at 20 Hz (50 ms)
 * during live races so subsequent runs can replay a silky-smooth glowing ghost car.
 */
export class GhostRecorder {
  readonly trackId: TrackId;
  readonly carPi: number;
  private readonly sampleIntervalMs: number;
  private lastSampledMs = -Infinity;
  private readonly frames: GhostKeyframe[] = [];

  constructor(trackId: TrackId, carPi: number, sampleIntervalMs = 50) {
    this.trackId = trackId;
    this.carPi = carPi;
    this.sampleIntervalMs = sampleIntervalMs;
  }

  recordSample(elapsedMs: number, vehicle: VehicleState, input: VehicleInput, force = false): void {
    const tMs = Math.max(0, Math.round(elapsedMs));
    if (!force && tMs - this.lastSampledMs < this.sampleIntervalMs) {
      return;
    }
    // Avoid duplicate timestamps on forced finish frame
    if (this.frames.length > 0 && this.frames[this.frames.length - 1].tMs === tMs) {
      this.frames.pop();
    }

    this.lastSampledMs = tMs;
    this.frames.push({
      tMs,
      x: roundN(vehicle.position.x, 3),
      y: roundN(vehicle.position.y, 3),
      z: roundN(vehicle.position.z, 3),
      yaw: roundN(vehicle.yaw, 4),
      pitch: roundN(vehicle.pitch, 4),
      roll: roundN(vehicle.roll, 4),
      trackDistanceS: roundN(vehicle.trackDistanceS, 2),
      speedKmh: roundN(vehicle.speedKmh, 1),
      wheelSpin: roundN(vehicle.wheels[0].spinAngle, 3),
      wheelSteer: roundN(vehicle.wheels[0].steerAngle, 4),
      inputs: {
        throttle: roundN(input.throttle, 2),
        brake: roundN(input.brake, 2),
        steer: roundN(input.steer, 2),
        nitro: Boolean(input.nitro && vehicle.nitroActive),
        drift: Boolean(input.drift || vehicle.drifting),
      },
    });
  }

  finalize(finishTimeMs: number, topSpeedKmh: number, completeRun = true): GhostReplayData | null {
    if (this.frames.length < 2) return null;
    return {
      version: 1,
      trackId: this.trackId,
      finishTimeMs: Math.max(1, Math.round(finishTimeMs)),
      topSpeedKmh: Math.round(topSpeedKmh),
      carPi: this.carPi,
      completeRun,
      recordedAtIso: new Date().toISOString(),
      frames: [...this.frames],
    };
  }

  getFrameCount(): number {
    return this.frames.length;
  }
}

/**
 * Interpolates a recorded GhostReplayData at arbitrary elapsed race timestamps
 * and computes live split-time deltas against the player's current track distance.
 */
export class GhostPlayer {
  readonly replay: GhostReplayData;
  readonly totalTrackLength: number;

  constructor(replay: GhostReplayData, totalTrackLength: number) {
    this.replay = replay;
    this.totalTrackLength = Math.max(1, totalTrackLength);
  }

  sampleAtTime(elapsedMs: number): GhostPoseSample {
    const frames = this.replay.frames;
    if (frames.length === 0) {
      return {
        active: false,
        finished: true,
        position: { x: 0, y: -100, z: 0 },
        yaw: 0,
        pitch: 0,
        roll: 0,
        trackDistanceS: 0,
        progressRatio: 0,
        speedKmh: 0,
        wheelSpin: 0,
        wheelSteer: 0,
        inputs: { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false },
        fadeAlpha: 0,
      };
    }

    const last = frames[frames.length - 1];
    if (elapsedMs >= last.tMs) {
      const overtimeMs = elapsedMs - last.tMs;
      const fadeAlpha = Math.max(0, 1 - overtimeMs / 2200);
      return {
        active: fadeAlpha > 0.02,
        finished: true,
        position: { x: last.x, y: last.y, z: last.z },
        yaw: last.yaw,
        pitch: 0,
        roll: last.roll,
        trackDistanceS: last.trackDistanceS,
        progressRatio: Math.min(1, Math.max(0, last.trackDistanceS / this.totalTrackLength)),
        speedKmh: 0,
        wheelSpin: last.wheelSpin,
        wheelSteer: 0,
        inputs: { throttle: 0, brake: 0, steer: 0, nitro: false, drift: false },
        fadeAlpha,
      };
    }

    if (elapsedMs <= frames[0].tMs) {
      const f = frames[0];
      return {
        active: true,
        finished: false,
        position: { x: f.x, y: f.y, z: f.z },
        yaw: f.yaw,
        pitch: f.pitch,
        roll: f.roll,
        trackDistanceS: f.trackDistanceS,
        progressRatio: Math.min(1, Math.max(0, f.trackDistanceS / this.totalTrackLength)),
        speedKmh: f.speedKmh,
        wheelSpin: f.wheelSpin,
        wheelSteer: f.wheelSteer,
        inputs: { ...f.inputs },
        fadeAlpha: 1,
      };
    }

    // Binary search for bracketing frames [lo, lo + 1]
    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].tMs <= elapsedMs) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const f0 = frames[lo];
    const f1 = frames[hi];
    const span = Math.max(1, f1.tMs - f0.tMs);
    const alpha = Math.max(0, Math.min(1, (elapsedMs - f0.tMs) / span));

    const trackDistanceS = f0.trackDistanceS + (f1.trackDistanceS - f0.trackDistanceS) * alpha;

    return {
      active: true,
      finished: false,
      position: {
        x: f0.x + (f1.x - f0.x) * alpha,
        y: f0.y + (f1.y - f0.y) * alpha,
        z: f0.z + (f1.z - f0.z) * alpha,
      },
      yaw: lerpAngleRadians(f0.yaw, f1.yaw, alpha),
      pitch: f0.pitch + (f1.pitch - f0.pitch) * alpha,
      roll: f0.roll + (f1.roll - f0.roll) * alpha,
      trackDistanceS,
      progressRatio: Math.min(1, Math.max(0, trackDistanceS / this.totalTrackLength)),
      speedKmh: f0.speedKmh + (f1.speedKmh - f0.speedKmh) * alpha,
      wheelSpin: f0.wheelSpin + (f1.wheelSpin - f0.wheelSpin) * alpha,
      wheelSteer: f0.wheelSteer + (f1.wheelSteer - f0.wheelSteer) * alpha,
      inputs: {
        throttle: f0.inputs.throttle + (f1.inputs.throttle - f0.inputs.throttle) * alpha,
        brake: f0.inputs.brake + (f1.inputs.brake - f0.inputs.brake) * alpha,
        steer: f0.inputs.steer + (f1.inputs.steer - f0.inputs.steer) * alpha,
        nitro: alpha < 0.5 ? f0.inputs.nitro : f1.inputs.nitro,
        drift: alpha < 0.5 ? f0.inputs.drift : f1.inputs.drift,
      },
      fadeAlpha: 1,
    };
  }

  /**
   * Computes player split delta vs recorded ghost at the player's current track distance S.
   * Negative ms = player is AHEAD (faster than ghost); Positive ms = player is BEHIND ghost.
   */
  computeSplitDeltaMs(playerTrackDistanceS: number, playerElapsedMs: number): number | null {
    const frames = this.replay.frames;
    if (frames.length < 2 || playerElapsedMs < 250) return null;

    const firstS = frames[0].trackDistanceS;
    const lastFrame = frames[frames.length - 1];
    if (playerTrackDistanceS <= firstS + 4) {
      return 0;
    }
    if (!this.replay.completeRun && playerTrackDistanceS > lastFrame.trackDistanceS) return null;
    if (playerTrackDistanceS >= lastFrame.trackDistanceS) {
      return Math.round(playerElapsedMs - lastFrame.tMs);
    }

    // Find first frame whose trackDistanceS >= playerTrackDistanceS
    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].trackDistanceS <= playerTrackDistanceS) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const f0 = frames[lo];
    const f1 = frames[hi];
    const distSpan = Math.max(0.01, f1.trackDistanceS - f0.trackDistanceS);
    const ratio = Math.max(0, Math.min(1, (playerTrackDistanceS - f0.trackDistanceS) / distSpan));
    const ghostTimeAtSameDist = f0.tMs + (f1.tMs - f0.tMs) * ratio;

    return Math.round(playerElapsedMs - ghostTimeAtSameDist);
  }
}

interface CompactGhostPayload {
  v: 1;
  id: TrackId;
  ft: number;
  ts: number;
  pi: number;
  cr?: boolean;
  at: string;
  // Packed rows: [tMs, x, y, z, yaw, pitch, roll, s, speed, spin, steer, thr, brk, str, flags]
  rows: number[][];
}

export function serializeGhostReplay(data: GhostReplayData): string {
  const payload: CompactGhostPayload = {
    v: 1,
    id: data.trackId,
    ft: data.finishTimeMs,
    ts: data.topSpeedKmh,
    pi: data.carPi,
    cr: data.completeRun,
    at: data.recordedAtIso,
    rows: data.frames.map((f) => [
      f.tMs,
      f.x,
      f.y,
      f.z,
      f.yaw,
      f.pitch,
      f.roll,
      f.trackDistanceS,
      f.speedKmh,
      f.wheelSpin,
      f.wheelSteer,
      f.inputs.throttle,
      f.inputs.brake,
      f.inputs.steer,
      (f.inputs.nitro ? 1 : 0) | (f.inputs.drift ? 2 : 0),
    ]),
  };
  return JSON.stringify(payload);
}

export function deserializeGhostReplay(raw: string | null): GhostReplayData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CompactGhostPayload>;
    if (
      parsed.v !== 1 ||
      !parsed.id ||
      typeof parsed.ft !== 'number' ||
      !Array.isArray(parsed.rows) ||
      parsed.rows.length < 2
    ) {
      return null;
    }
    const frames: GhostKeyframe[] = parsed.rows.map((r) => ({
      tMs: Number(r[0]) || 0,
      x: Number(r[1]) || 0,
      y: Number(r[2]) || 0,
      z: Number(r[3]) || 0,
      yaw: Number(r[4]) || 0,
      pitch: Number(r[5]) || 0,
      roll: Number(r[6]) || 0,
      trackDistanceS: Number(r[7]) || 0,
      speedKmh: Number(r[8]) || 0,
      wheelSpin: Number(r[9]) || 0,
      wheelSteer: Number(r[10]) || 0,
      inputs: {
        throttle: Number(r[11]) || 0,
        brake: Number(r[12]) || 0,
        steer: Number(r[13]) || 0,
        nitro: ((Number(r[14]) || 0) & 1) !== 0,
        drift: ((Number(r[14]) || 0) & 2) !== 0,
      },
    }));
    return {
      version: 1,
      trackId: parsed.id,
      finishTimeMs: parsed.ft,
      topSpeedKmh: typeof parsed.ts === 'number' ? parsed.ts : 320,
      carPi: typeof parsed.pi === 'number' ? parsed.pi : 842,
      completeRun: parsed.cr !== false,
      recordedAtIso: typeof parsed.at === 'string' ? parsed.at : '',
      frames,
    };
  } catch {
    return null;
  }
}

export function formatGhostDelta(deltaMs: number | null): string {
  if (deltaMs === null) return '';
  const sign = deltaMs <= 0 ? '-' : '+';
  const absSec = Math.min(99.99, Math.abs(deltaMs) / 1000);
  return `${sign}${absSec.toFixed(2)}S`;
}
