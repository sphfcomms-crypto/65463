import type { VehicleState } from './vehiclePhysics';

function snapshot(v: VehicleState): VehicleState {
  return {
    ...v,
    position: { ...v.position },
    velocity: { ...v.velocity },
    wheels: v.wheels.map(wheel => ({ ...wheel })) as VehicleState['wheels'],
  };
}

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

// Preserve only the last two fixed steps. Rendering is at most one physics
// tick behind and cannot feed interpolated positions back into collisions.
export class VisualMotion {
  private readonly previous: VehicleState[];
  readonly vehicles: VehicleState[];

  constructor(private readonly live: VehicleState[]) {
    this.previous = live.map(snapshot);
    this.vehicles = live.map(snapshot);
  }

  capture() {
    for (let i = 0; i < this.live.length; i++) {
      const a = this.previous[i], v = this.live[i];
      Object.assign(a.position, v.position);
      a.trackDistanceS = v.trackDistanceS;
      a.lateralOffset = v.lateralOffset;
      a.yaw = v.yaw;
      a.roll = v.roll;
      a.pitch = v.pitch;
      a.angularYawRate = v.angularYawRate;
      for (let w = 0; w < 4; w++) {
        a.wheels[w].spinAngle = v.wheels[w].spinAngle;
        a.wheels[w].steerAngle = v.wheels[w].steerAngle;
      }
    }
  }

  interpolate(alpha: number) {
    for (let i = 0; i < this.live.length; i++) {
      const a = this.previous[i], b = this.live[i], out = this.vehicles[i];
      const { position, wheels, velocity } = out;
      Object.assign(out, b);
      out.position = position;
      out.wheels = wheels;
      out.velocity = Object.assign(velocity, b.velocity);
      position.x = mix(a.position.x, b.position.x, alpha);
      position.y = mix(a.position.y, b.position.y, alpha);
      position.z = mix(a.position.z, b.position.z, alpha);
      out.trackDistanceS = mix(a.trackDistanceS, b.trackDistanceS, alpha);
      out.lateralOffset = mix(a.lateralOffset, b.lateralOffset, alpha);
      const delta = b.yaw - a.yaw;
      out.yaw = a.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * alpha;
      out.pitch = mix(a.pitch, b.pitch, alpha);
      out.roll = mix(a.roll, b.roll, alpha);
      out.angularYawRate = mix(a.angularYawRate, b.angularYawRate, alpha);
      for (let w = 0; w < 4; w++) {
        const from = a.wheels[w], to = b.wheels[w], wheel = wheels[w];
        wheel.skidding = to.skidding;
        wheel.compression = to.compression;
        wheel.spinAngle = mix(from.spinAngle, to.spinAngle, alpha);
        wheel.steerAngle = mix(from.steerAngle, to.steerAngle, alpha);
      }
    }
  }
}
