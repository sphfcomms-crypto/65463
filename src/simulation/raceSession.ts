import { VisualMotion } from './visualMotion';
import { CarStats } from '../data/car';
import { TrackDefinition } from '../data/tracks';
import { GhostPlayer, GhostPoseSample, GhostRecorder, GhostReplayData } from './ghostSystem';
import { TrackSpline } from './spline';
import {
  createVehicleState,
  resolveVehiclePairCollision,
  stepVehiclePhysics,
  VehicleInput,
  VehicleState,
} from './vehiclePhysics';
import {
  computeSurfaceFriction,
  DynamicWeatherController,
  TimeOfDayPreset,
  WeatherEnvironmentState,
  WeatherPreset,
} from './weatherSystem';

export type AiDrivingPolicy = 'apex_precision' | 'late_brake_booster' | 'slipstream_hunter';

interface RivalController {
  vehicle: VehicleState;
  policy: AiDrivingPolicy;
  stats: CarStats;
  targetLane: number;
  laneTimer: number;
}

// At the end of the timed spline the GLB continues along a flat tangent.
// Let finished rivals slow on this apron instead of driving off the map
// when a player stops to look around. Keep the timed distance fixed.
function coastAfterFinish(v: VehicleState, spline: TrackSpline, dt: number) {
  const end = spline.samples[spline.samples.length - 1];
  const { position: p, right: r } = end;
  const heading = Math.atan2(end.tangent.x, -end.tangent.z);
  const dx = Math.sin(heading),
    dz = -Math.cos(heading);
  v.speedMs *= Math.exp(-0.69 * dt);
  if (v.speedMs < 0.25) v.speedMs = 0;
  const ds = v.speedMs * dt;
  const distance = Math.max(0, (v.position.x - p.x) * dx + (v.position.z - p.z) * dz) + ds;
  v.position.x = p.x + dx * distance + r.x * v.lateralOffset;
  v.position.z = p.z + dz * distance + r.z * v.lateralOffset;
  v.position.y = p.y;
  v.velocity.x = dx * v.speedMs;
  v.velocity.z = dz * v.speedMs;
  v.yaw = heading;
  v.speedKmh = v.speedMs * 3.6;
  v.drifting = v.nitroActive = false;
  v.pitch = v.speedMs > 3 ? 0.026 : 0;
  v.roll = v.angularYawRate = 0;
  for (const wheel of v.wheels) {
    wheel.spinAngle += ds / 0.359;
    wheel.skidding = false;
    wheel.steerAngle = 0;
  }
}

export interface RaceFinishSummary {
  place: number;
  elapsedMs: number;
  topSpeedKmh: number;
  recordedGhost: GhostReplayData | null;
}

export interface RaceSessionOptions {
  weatherPreset?: WeatherPreset;
  todPreset?: TimeOfDayPreset;
  existingGhost?: GhostReplayData | null;
  ghostEnabled?: boolean;
}

const EMPTY_INPUT: VehicleInput = {
  throttle: 0,
  brake: 0,
  steer: 0,
  nitro: false,
  drift: false,
  recover: false,
};

export class RaceSession {
  readonly track: TrackDefinition;
  readonly spline: TrackSpline;
  readonly player: VehicleState;
  readonly rivals: RivalController[];
  readonly allVehicles: VehicleState[];
  readonly motion: VisualMotion;
  visualMs = 0;
  private recoverPending = false;
  readonly weather: DynamicWeatherController;
  readonly ghostRecorder: GhostRecorder;
  readonly ghostPlayer: GhostPlayer | null;

  ghostEnabled: boolean;
  weatherState: WeatherEnvironmentState;
  ghostSample: GhostPoseSample | null = null;
  ghostDeltaMs: number | null = null;

  elapsedMs = 0;
  finished = false;
  finishSummary: RaceFinishSummary | null = null;
  checkpointsCleared = 0;
  readonly totalCheckpoints = 5;

  private simAccumulator = 0;
  private readonly fixedDt = 1 / 120;

  constructor(track: TrackDefinition, playerStats: CarStats, options: RaceSessionOptions = {}) {
    this.track = track;
    this.spline = new TrackSpline(track.controlPoints3D, track.roadWidth, track.minimapPoints);

    this.weather = new DynamicWeatherController(
      track,
      options.weatherPreset ?? 'dynamic',
      options.todPreset ?? 'dynamic'
    );
    this.weatherState = this.weather.getSnapshot(24);

    // Player starts P3 behind 2 distinct AI supercars, matching screens/06..08 drama
    this.player = createVehicleState(
      'player',
      'VELARO FURIA R',
      true,
      '#c91422',
      '#dafe32',
      this.spline,
      16,
      0
    );

    this.ghostRecorder = new GhostRecorder(track.id, playerStats.performanceIndex, 50);
    this.ghostRecorder.recordSample(0, this.player, EMPTY_INPUT, true);

    this.ghostEnabled = options.ghostEnabled !== false;
    this.ghostPlayer =
      options.existingGhost && options.existingGhost.frames.length >= 2
        ? new GhostPlayer(options.existingGhost, this.spline.totalLength)
        : null;
    if (this.ghostPlayer && this.ghostEnabled) {
      this.ghostSample = this.ghostPlayer.sampleAtTime(0);
    }

    // Rival 1: Apex Precision policy (early apex line, smooth corner exit, cobalt metallic)
    const rival1Vehicle = createVehicleState(
      'rival-1',
      'TEMPESTA GT',
      false,
      '#1758c9',
      '#4cf6ff',
      this.spline,
      28.7,
      2.46
    );
    const rival1Stats: CarStats = {
      ...playerStats,
      topSpeedKmh: Math.max(330, playerStats.topSpeedKmh - 14),
      acceleration: Math.max(82, playerStats.acceleration - 3),
      handling: playerStats.handling + 3,
      nitro: 74,
    };

    // Rival 2: Late-Brake Booster policy (aggressive straight-line nitro bursts, gunmetal gold)
    const rival2Vehicle = createVehicleState(
      'rival-2',
      'LUCE RS',
      false,
      '#2c333d',
      '#ffda58',
      this.spline,
      38,
      -3.25
    );
    const rival2Stats: CarStats = {
      ...playerStats,
      topSpeedKmh: Math.max(334, playerStats.topSpeedKmh - 10),
      acceleration: Math.max(84, playerStats.acceleration - 2),
      handling: Math.max(76, playerStats.handling - 4),
      nitro: 82,
    };

    this.rivals = [
      {
        vehicle: rival1Vehicle,
        policy: 'apex_precision',
        stats: rival1Stats,
        targetLane: 2.2,
        laneTimer: 1.8,
      },
      {
        vehicle: rival2Vehicle,
        policy: 'late_brake_booster',
        stats: rival2Stats,
        targetLane: -1.9,
        laneTimer: 2.6,
      },
    ];

    this.allVehicles = [this.player, rival1Vehicle, rival2Vehicle];
    this.motion = new VisualMotion(this.allVehicles);
  }

  setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
    if (!enabled) {
      this.ghostSample = null;
      this.ghostDeltaMs = null;
    } else if (this.ghostPlayer) {
      this.ghostSample = this.ghostPlayer.sampleAtTime(this.elapsedMs);
      this.ghostDeltaMs = this.ghostPlayer.computeSplitDeltaMs(
        this.player.trackDistanceS,
        this.elapsedMs
      );
    }
  }

  exportPartialGhostIfEligible(): GhostReplayData | null {
    if (this.finished) return this.finishSummary?.recordedGhost ?? null;
    if (this.player.trackDistanceS < 28 || this.ghostRecorder.getFrameCount() < 3) {
      return null;
    }
    this.ghostRecorder.recordSample(this.elapsedMs, this.player, EMPTY_INPUT, true);
    return this.ghostRecorder.finalize(this.elapsedMs, this.player.topSpeedAchievedKmh, false);
  }

  private computeAiInput(rival: RivalController, dt: number): VehicleInput {
    const v = rival.vehicle;
    const wetCaution = this.weatherState.surfaceWetness * 18;
    const lookaheadDist = (rival.policy === 'apex_precision' ? 42 : 31) + wetCaution * 0.35;
    const ahead = this.spline.sampleAtDistance(
      Math.min(this.spline.totalLength, v.trackDistanceS + lookaheadDist)
    );

    rival.laneTimer -= dt;
    if (rival.laneTimer <= 0) {
      if (rival.policy === 'apex_precision') {
        const curveSign = Math.sign(ahead.curvature);
        rival.targetLane = curveSign !== 0 ? -curveSign * 3.4 : 1.6;
        rival.laneTimer = 1.4;
      } else {
        const deltaToPlayer = v.trackDistanceS - this.player.trackDistanceS;
        if (deltaToPlayer > 0 && deltaToPlayer < 45 && Math.abs(ahead.curvature) < 0.008) {
          rival.targetLane = Math.max(-4.2, Math.min(4.2, this.player.lateralOffset));
        } else {
          rival.targetLane = rival.targetLane > 0 ? -2.8 : 2.8;
        }
        rival.laneTimer = 2.1;
      }
    }

    const targetX = ahead.position.x + ahead.right.x * rival.targetLane;
    const targetZ = ahead.position.z + ahead.right.z * rival.targetLane;
    const desiredYaw = Math.atan2(targetX - v.position.x, -(targetZ - v.position.z));

    let yawErr = desiredYaw - v.yaw;
    while (yawErr > Math.PI) yawErr -= Math.PI * 2;
    while (yawErr < -Math.PI) yawErr += Math.PI * 2;

    const laneError = rival.targetLane - v.lateralOffset;
    const steer = Math.max(-1, Math.min(1, laneError * 0.166 + yawErr * 0.52));
    const absCurve = Math.abs(ahead.curvature);

    const leadOverPlayer = v.trackDistanceS - this.player.trackDistanceS;
    const paceMod = leadOverPlayer > 120 ? 0.84 : leadOverPlayer < -95 ? 1.04 : 0.95;

    let throttle = 0.96 * paceMod;
    let brake = 0;
    let nitro = false;
    let drift = false;

    if (rival.policy === 'apex_precision') {
      if (absCurve > 0.014 && v.speedKmh > 225 - wetCaution) {
        throttle = 0.55;
        brake = 0.28 + this.weatherState.surfaceWetness * 0.08;
      }
      nitro =
        absCurve < 0.005 &&
        v.nitroAmount > 55 &&
        leadOverPlayer < 35 &&
        this.weatherState.surfaceWetness < 0.88;
    } else {
      if (absCurve > 0.018 && v.speedKmh > 245 - wetCaution) {
        throttle = 0.4;
        brake = 0.45 + this.weatherState.surfaceWetness * 0.08;
        drift = Math.abs(steer) > 0.45;
      }
      nitro = absCurve < 0.007 && v.nitroAmount > 35 && leadOverPlayer < 60;
    }

    return {
      throttle: Math.min(1, Math.max(0.25, throttle)),
      brake,
      steer,
      nitro,
      drift,
      recover: false,
    };
  }

  step(realDt: number, playerInput: VehicleInput, playerStats: CarStats): void {
    const clampedDt = Math.min(0.125, Math.max(0, realDt));
    if (this.finished) return;
    this.simAccumulator += clampedDt;

    // Step dynamic weather & time-of-day once per frame
    this.weatherState = this.weather.step(clampedDt, this.player.progressRatio);

    // A 144 Hz display can submit a frame without a 120 Hz physics tick.
    this.recoverPending ||= playerInput.recover;

    while (this.simAccumulator >= this.fixedDt) {
      this.simAccumulator -= this.fixedDt;
      if (this.simAccumulator < this.fixedDt) this.motion.capture();

      if (!this.finished) {
        this.elapsedMs += this.fixedDt * 1000;
      }

      const stepInput: VehicleInput = this.finished
        ? { ...EMPTY_INPUT, brake: 0.35 }
        : { ...playerInput, recover: this.recoverPending };
      this.recoverPending = false;

      const playerFriction = computeSurfaceFriction(
        this.weatherState.surfaceWetness,
        this.weatherState.puddleCoverage,
        this.player.trackDistanceS
      );
      stepVehiclePhysics(
        this.player,
        stepInput,
        playerStats,
        this.spline,
        this.fixedDt,
        playerFriction
      );

      for (const rival of this.rivals) {
        if (rival.vehicle.trackDistanceS >= this.spline.totalLength) {
          coastAfterFinish(rival.vehicle, this.spline, this.fixedDt);
          continue;
        }
        const aiIn = this.computeAiInput(rival, this.fixedDt);
        const rivalFriction = computeSurfaceFriction(
          this.weatherState.surfaceWetness,
          this.weatherState.puddleCoverage,
          rival.vehicle.trackDistanceS
        );
        stepVehiclePhysics(
          rival.vehicle,
          aiIn,
          rival.stats,
          this.spline,
          this.fixedDt,
          rivalFriction
        );
      }

      // Pairwise physical vehicle collision resolution (ghost car is holographic & non-colliding)
      resolveVehiclePairCollision(this.player, this.rivals[0].vehicle);
      resolveVehiclePairCollision(this.player, this.rivals[1].vehicle);
      resolveVehiclePairCollision(this.rivals[0].vehicle, this.rivals[1].vehicle);

      // Recover snaps onto the road. Do not draw a sweep across lanes.
      if (stepInput.recover) this.motion.capture();

      // Record player pose & inputs at 20 Hz while racing
      if (!this.finished) {
        this.ghostRecorder.recordSample(this.elapsedMs, this.player, stepInput, false);
      }

      // Update checkpoints cleared
      const nextCheckpointThreshold =
        ((this.checkpointsCleared + 1) / (this.totalCheckpoints + 1)) * this.spline.totalLength;
      if (
        this.checkpointsCleared < this.totalCheckpoints &&
        this.player.trackDistanceS >= nextCheckpointThreshold
      ) {
        this.checkpointsCleared += 1;
      }

      // Finish line detection
      if (!this.finished && this.player.trackDistanceS >= this.spline.totalLength - 12) {
        this.finished = true;
        this.player.progressRatio = 1;
        this.ghostRecorder.recordSample(this.elapsedMs, this.player, stepInput, true);
        const finalElapsedMs = Math.round(this.elapsedMs);
        const finalTopSpeed = Math.round(this.player.topSpeedAchievedKmh);
        const recordedGhost = this.ghostRecorder.finalize(finalElapsedMs, finalTopSpeed, true);
        this.finishSummary = {
          place: this.getPlayerRank(),
          elapsedMs: finalElapsedMs,
          topSpeedKmh: finalTopSpeed,
          recordedGhost,
        };
        break;
      }
    }

    const alpha = this.finished ? 1 : this.simAccumulator / this.fixedDt;
    this.motion.interpolate(alpha);
    this.visualMs = Math.max(0, this.elapsedMs - (1 - alpha) * this.fixedDt * 1000);

    // Ghost pose follows the display clock. Scores and splits use simulation time.
    if (this.ghostPlayer && this.ghostEnabled) {
      this.ghostSample = this.ghostPlayer.sampleAtTime(this.visualMs);
      this.ghostDeltaMs = this.ghostPlayer.computeSplitDeltaMs(
        this.player.trackDistanceS,
        this.elapsedMs
      );
    } else {
      this.ghostSample = null;
      this.ghostDeltaMs = null;
    }
  }

  getSortedStandings(): VehicleState[] {
    return [...this.allVehicles].sort((a, b) => b.trackDistanceS - a.trackDistanceS);
  }

  getPlayerRank(): number {
    const standings = this.getSortedStandings();
    const idx = standings.findIndex((v) => v.isPlayer);
    return idx >= 0 ? idx + 1 : 3;
  }

  getVehicleRank(id: string): number {
    const standings = this.getSortedStandings();
    const idx = standings.findIndex((v) => v.id === id);
    return idx >= 0 ? idx + 1 : 3;
  }
}
