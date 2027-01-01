import { CarStats } from '../data/car';
import { Vec3Tuple } from '../data/tracks';
import { TrackSpline } from './spline';
import { DRY_SURFACE_FRICTION, SurfaceFrictionModifiers } from './weatherSystem';

export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (left = -1, right = +1)
  nitro: boolean;
  drift: boolean;
  recover: boolean;
}

export interface WheelVisualState {
  compression: number; // meters
  spinAngle: number; // radians
  steerAngle: number; // radians
  skidding: boolean;
}

export interface VehicleState {
  id: string;
  label: string;
  isPlayer: boolean;
  liveryColor: string;
  accentColor: string;
  position: Vec3Tuple;
  velocity: Vec3Tuple;
  yaw: number; // radians, 0 = -Z forward
  pitch: number; // squat / dive radians
  roll: number; // cornering roll + road bank radians
  angularYawRate: number;
  speedMs: number;
  speedKmh: number;
  topSpeedAchievedKmh: number;
  gear: number; // 1..7
  rpm: number; // 1200..8800
  rpmNormalized: number; // 0..1
  nitroAmount: number; // 0..100
  nitroActive: boolean;
  drifting: boolean;
  slipAngle: number;
  trackDistanceS: number;
  lateralOffset: number;
  progressRatio: number;
  impactIntensity: number;
  impactSide: number; // -1 left barrier, +1 right barrier, 0 vehicle
  wheels: [WheelVisualState, WheelVisualState, WheelVisualState, WheelVisualState];
}

export function createVehicleState(
  id: string,
  label: string,
  isPlayer: boolean,
  liveryColor: string,
  accentColor: string,
  spline: TrackSpline,
  startS: number,
  lateralLaneOffset: number
): VehicleState {
  const smp = spline.sampleAtDistance(startS);
  const yaw = Math.atan2(smp.tangent.x, -smp.tangent.z);
  return {
    id,
    label,
    isPlayer,
    liveryColor,
    accentColor,
    position: {
      x: smp.position.x + smp.right.x * lateralLaneOffset,
      y: smp.position.y + smp.right.y * lateralLaneOffset,
      z: smp.position.z + smp.right.z * lateralLaneOffset,
    },
    velocity: { x: 0, y: 0, z: 0 },
    yaw,
    pitch: 0,
    roll: smp.bankAngle,
    angularYawRate: 0,
    speedMs: 0,
    speedKmh: 0,
    topSpeedAchievedKmh: 0,
    gear: 1,
    rpm: 1400,
    rpmNormalized: 0.14,
    nitroAmount: 82,
    nitroActive: false,
    drifting: false,
    slipAngle: 0,
    trackDistanceS: startS,
    lateralOffset: lateralLaneOffset,
    progressRatio: startS / spline.totalLength,
    impactIntensity: 0,
    impactSide: 0,
    wheels: [
      { compression: 0.04, spinAngle: 0, steerAngle: 0, skidding: false },
      { compression: 0.04, spinAngle: 0, steerAngle: 0, skidding: false },
      { compression: 0.04, spinAngle: 0, steerAngle: 0, skidding: false },
      { compression: 0.04, spinAngle: 0, steerAngle: 0, skidding: false },
    ],
  };
}

export function stepVehiclePhysics(
  v: VehicleState,
  input: VehicleInput,
  stats: CarStats,
  spline: TrackSpline,
  dt: number,
  surfaceFriction: SurfaceFrictionModifiers = DRY_SURFACE_FRICTION
): void {
  v.impactIntensity = Math.max(0, v.impactIntensity - dt * 4.2);

  if (input.recover) {
    const smp = spline.sampleAtDistance(v.trackDistanceS);
    v.position.x = smp.position.x;
    v.position.y = smp.position.y;
    v.position.z = smp.position.z;
    v.velocity.x = smp.tangent.x * 24;
    v.velocity.y = smp.tangent.y * 24;
    v.velocity.z = smp.tangent.z * 24;
    v.yaw = Math.atan2(smp.tangent.x, -smp.tangent.z);
    v.angularYawRate = 0;
    v.drifting = false;
    v.lateralOffset = 0;
    v.speedMs = 24;
    v.speedKmh = 24 * 3.6;
    return;
  }

  const fwdX = Math.sin(v.yaw);
  const fwdZ = -Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = Math.sin(v.yaw);

  let forwardSpeed = v.velocity.x * fwdX + v.velocity.z * fwdZ;
  let lateralSpeed = v.velocity.x * rightX + v.velocity.z * rightZ;

  // Nitro boost activation & recharge
  const canNitro = input.nitro && v.nitroAmount > 1.5 && input.throttle > 0.1;
  v.nitroActive = canNitro;
  if (canNitro) {
    const drainRate = 23 - (stats.nitro - 76) * 0.3;
    v.nitroAmount = Math.max(0, v.nitroAmount - drainRate * dt);
  } else {
    const passiveGain = Math.abs(forwardSpeed) > 22 ? 2.6 : 0.9;
    const driftGain = v.drifting ? 13.0 : 0;
    v.nitroAmount = Math.min(100, v.nitroAmount + (passiveGain + driftGain) * dt);
  }

  const maxSpeedKmh = stats.topSpeedKmh + (v.nitroActive ? 28 : 0);
  const maxSpeedMs = maxSpeedKmh / 3.6;

  // Powertrain acceleration curve coupled to upgrades + wet asphalt traction
  const accelFactor =
    (26.5 + (stats.acceleration - 88) * 0.72) * surfaceFriction.tractionAccelMultiplier;
  const speedRatio = Math.min(1.05, Math.max(0, forwardSpeed / Math.max(1, maxSpeedMs)));
  const torqueEnvelope = Math.max(0.16, 1 - Math.pow(speedRatio, 2.3));
  const nitroThrust = v.nitroActive ? 17.0 + (stats.nitro - 76) * 0.28 : 0;

  let longAccel = input.throttle * accelFactor * torqueEnvelope + nitroThrust;

  // Braking & reverse modulated by wet asphalt braking friction
  if (input.brake > 0.01) {
    if (forwardSpeed > 1.2) {
      longAccel -= input.brake * 46.0 * surfaceFriction.brakingGripMultiplier;
    } else {
      longAccel -= input.brake * 15.0 * surfaceFriction.brakingGripMultiplier;
    }
  }

  // Aerodynamic drag & rolling resistance (standing water adds subtle puddle drag)
  const puddleDrag = surfaceFriction.hydroplaneFactor * 0.045 * Math.max(0, forwardSpeed);
  const drag = 0.00086 * forwardSpeed * Math.abs(forwardSpeed) + 0.045 * forwardSpeed + puddleDrag;
  longAccel -= drag;

  forwardSpeed = Math.max(-16, Math.min(maxSpeedMs * 1.03, forwardSpeed + longAccel * dt));

  // Steering, wet asphalt lateral grip & Shift-Drift physics
  const baseHandlingGrip = 11.2 + (stats.handling - 82) * 0.25;
  const handlingGrip = baseHandlingGrip * surfaceFriction.lateralGripMultiplier;
  const speedSteerAtten = 1 / (1 + Math.pow(Math.max(0, forwardSpeed) / 72, 1.3));
  const maxSteerAngle = 0.44 * speedSteerAtten + 0.09;
  const wheelSteer = input.steer * maxSteerAngle;

  const wetSlideThreshold = 7.5 * surfaceFriction.lateralGripMultiplier;
  const wantsDrift = input.drift && forwardSpeed > 18 && Math.abs(input.steer) > 0.14;
  v.drifting = wantsDrift || Math.abs(lateralSpeed) > wetSlideThreshold;

  const cornerGripScale = 0.72 + 0.28 * surfaceFriction.lateralGripMultiplier;
  const targetYawRate =
    (input.steer *
      (wantsDrift ? 1.78 * surfaceFriction.driftEaseMultiplier : 1.25 * cornerGripScale) *
      Math.min(1, Math.abs(forwardSpeed) / 13)) /
    (1 + Math.max(0, forwardSpeed) * 0.0105);
  const yawResponsiveness =
    (wantsDrift ? 8.0 : 12.2) * (0.78 + 0.22 * surfaceFriction.lateralGripMultiplier);
  v.angularYawRate += (targetYawRate - v.angularYawRate) * Math.min(1, yawResponsiveness * dt);
  // Arcade assist carries the bend under the wheels. Steering and handbrake
  // control the slip relative to it, so a short key press can actually change lanes.
  const road = spline.sampleAtDistance(v.trackDistanceS);
  const heading = Math.atan2(road.tangent.x, -road.tangent.z);
  const offsetYaw = Math.atan2(Math.sin(heading - v.yaw), Math.cos(heading - v.yaw));
  const centering = wantsDrift ? 2.65 : input.steer === 0 ? 6.3 : 4.1;
  const pathSpeed = forwardSpeed / Math.max(0.72, 1 - road.curvature * v.lateralOffset);
  const follow = v.isPlayer ? 0.89 : 0.98;
  v.yaw += (v.angularYawRate + follow * road.curvature * pathSpeed + offsetYaw * centering) * dt;

  // Wet asphalt induces natural outward lateral slip during high-speed cornering & drifting
  if (wantsDrift) {
    lateralSpeed += -input.steer * forwardSpeed * 0.36 * surfaceFriction.driftEaseMultiplier * dt;
  } else if (
    surfaceFriction.lateralGripMultiplier < 0.96 &&
    Math.abs(input.steer) > 0.2 &&
    forwardSpeed > 26
  ) {
    const wetSlipPush = (1 - surfaceFriction.lateralGripMultiplier) * 0.55;
    lateralSpeed += -input.steer * forwardSpeed * wetSlipPush * dt;
  }
  const lateralDamping = wantsDrift ? 2.5 * surfaceFriction.lateralGripMultiplier : handlingGrip;
  lateralSpeed *= Math.exp(-lateralDamping * dt);

  const newFwdX = Math.sin(v.yaw);
  const newFwdZ = -Math.cos(v.yaw);
  const newRightX = Math.cos(v.yaw);
  const newRightZ = Math.sin(v.yaw);

  v.velocity.x = newFwdX * forwardSpeed + newRightX * lateralSpeed;
  v.velocity.z = newFwdZ * forwardSpeed + newRightZ * lateralSpeed;

  v.position.x += v.velocity.x * dt;
  v.position.z += v.velocity.z * dt;

  // Project onto 3D spline surface + guardrail collision response
  const start = spline.samples[0];
  if (
    v.trackDistanceS < 2 &&
    (v.position.x - start.position.x) * start.tangent.x +
      (v.position.z - start.position.z) * start.tangent.z <
      0
  ) {
    v.position.x = start.position.x + start.right.x * v.lateralOffset;
    v.position.z = start.position.z + start.right.z * v.lateralOffset;
    v.velocity.x = v.velocity.z = 0;
  }
  const proj = spline.projectWorldPoint(v.position, v.trackDistanceS);
  const halfWidth = spline.roadWidth * 0.5 - 1.15;

  let clampedLat = proj.lateralOffset;
  if (Math.abs(proj.lateralOffset) > halfWidth) {
    const sign = Math.sign(proj.lateralOffset);
    clampedLat = sign * halfWidth;
    v.position.x = proj.sample.position.x + proj.sample.right.x * clampedLat;
    v.position.z = proj.sample.position.z + proj.sample.right.z * clampedLat;

    const trackYaw = Math.atan2(proj.sample.tangent.x, -proj.sample.tangent.z);
    let yawDiff = trackYaw - v.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    v.yaw += yawDiff * 0.42;
    const scrape = v.impactIntensity > 0.1;
    forwardSpeed *= scrape ? 0.994 : 0.88;
    if (scrape) v.angularYawRate *= 0.3;
    v.velocity.x = Math.sin(v.yaw) * forwardSpeed;
    v.velocity.z = -Math.cos(v.yaw) * forwardSpeed;
    v.impactIntensity = Math.min(1, Math.abs(forwardSpeed) / 42);
    v.impactSide = sign;
  }

  const roadY = proj.sample.position.y + proj.sample.right.y * clampedLat;
  v.position.y = roadY;

  v.trackDistanceS = Math.max(v.trackDistanceS - 18, proj.sample.s);
  v.lateralOffset = clampedLat;
  v.progressRatio = Math.min(1, Math.max(0, v.trackDistanceS / spline.totalLength));

  v.speedMs = Math.hypot(v.velocity.x, v.velocity.z);
  v.speedKmh = v.speedMs * 3.6;
  if (v.speedKmh > v.topSpeedAchievedKmh) {
    v.topSpeedAchievedKmh = v.speedKmh;
  }

  v.slipAngle = Math.atan2(lateralSpeed, Math.max(2, Math.abs(forwardSpeed)));

  // Suspension pitch & cornering roll
  const targetPitch = Math.max(-0.045, Math.min(0.055, -longAccel * 0.0014));
  const targetRoll =
    proj.sample.bankAngle +
    Math.max(-0.08, Math.min(0.08, v.angularYawRate * forwardSpeed * 0.0011));
  v.pitch += (targetPitch - v.pitch) * Math.min(1, 13 * dt);
  v.roll += (targetRoll - v.roll) * Math.min(1, 13 * dt);

  // Automatic 7-speed sequential sport transmission & RPM
  const normSpeed = Math.min(1, v.speedKmh / Math.max(260, stats.topSpeedKmh));
  const desiredGear = Math.min(7, Math.max(1, Math.floor(normSpeed * 6.85) + 1));
  v.gear = desiredGear;

  const bandMin = v.gear === 1 ? 1400 : 4500;
  const gearSpan = Math.max(1, maxSpeedMs / 7);
  const localGearProgress = Math.min(
    1.05,
    Math.max(0, (v.speedMs - (v.gear - 1) * gearSpan * 0.82) / (gearSpan * 1.24))
  );
  const nitroRpmKick = v.nitroActive ? 450 : 0;
  const targetRpm = Math.min(8750, bandMin + localGearProgress * (8450 - bandMin) + nitroRpmKick);
  v.rpm += (targetRpm - v.rpm) * Math.min(1, 18 * dt);
  v.rpmNormalized = Math.min(1, Math.max(0.08, (v.rpm - 1000) / 7800));

  // 4-wheel spin, steering, suspension compression & skid flags
  const wheelRadius = 0.359;
  const dSpin = (forwardSpeed / wheelRadius) * dt;
  const frontLoad = 0.04 - v.pitch * 0.45;
  const rearLoad = 0.04 + v.pitch * 0.45;
  const rollLoad = v.roll * 0.38;

  // FL, FR, RL, RR
  v.wheels[0].spinAngle += dSpin;
  v.wheels[0].steerAngle = -wheelSteer;
  v.wheels[0].compression = Math.max(0.01, Math.min(0.09, frontLoad - rollLoad));
  v.wheels[0].skidding = false;

  v.wheels[1].spinAngle += dSpin;
  v.wheels[1].steerAngle = -wheelSteer;
  v.wheels[1].compression = Math.max(0.01, Math.min(0.09, frontLoad + rollLoad));
  v.wheels[1].skidding = false;

  const rearSkid = v.drifting || (input.brake > 0.7 && forwardSpeed > 18);
  v.wheels[2].spinAngle += dSpin * (v.nitroActive ? 1.15 : 1);
  v.wheels[2].steerAngle = 0;
  v.wheels[2].compression = Math.max(0.01, Math.min(0.09, rearLoad - rollLoad));
  v.wheels[2].skidding = rearSkid;

  v.wheels[3].spinAngle += dSpin * (v.nitroActive ? 1.15 : 1);
  v.wheels[3].steerAngle = 0;
  v.wheels[3].compression = Math.max(0.01, Math.min(0.09, rearLoad + rollLoad));
  v.wheels[3].skidding = rearSkid;
}

export function resolveVehiclePairCollision(a: VehicleState, b: VehicleState): void {
  const dx = b.position.x - a.position.x;
  const dz = b.position.z - a.position.z;
  // Capsule contact in the average heading frame. Separate bumper and side
  // clearances stop cars from passing through one another in a slipstream.
  if (dx * dx + dz * dz > 25) return;
  const yaw = (a.yaw + b.yaw) * 0.5;
  const fx = Math.sin(yaw),
    fz = -Math.cos(yaw);
  const segment = Math.max(-2.62, Math.min(2.62, dx * fx + dz * fz));
  const gapX = dx - fx * segment;
  const gapZ = dz - fz * segment;
  const dist = Math.hypot(gapX, gapZ);
  const minRadius = 2.1;
  if (dist >= minRadius || dist < 1e-5) return;

  const nx = gapX / dist;
  const nz = gapZ / dist;
  const overlap = (minRadius - dist) * 0.52;

  a.position.x -= nx * overlap;
  a.position.z -= nz * overlap;
  b.position.x += nx * overlap;
  b.position.z += nz * overlap;

  const relVx = b.velocity.x - a.velocity.x;
  const relVz = b.velocity.z - a.velocity.z;
  const closing = relVx * nx + relVz * nz;
  if (closing < 0) {
    const impulse = -closing * 0.62;
    a.velocity.x -= nx * impulse;
    a.velocity.z -= nz * impulse;
    b.velocity.x += nx * impulse;
    b.velocity.z += nz * impulse;
    const hitMag = Math.min(1, Math.abs(closing) / 22);
    a.impactIntensity = Math.max(a.impactIntensity, hitMag);
    b.impactIntensity = Math.max(b.impactIntensity, hitMag);
    a.impactSide = 0;
    b.impactSide = 0;
  }
}
