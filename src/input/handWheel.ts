// Positions use the mirrored selfie view, with y increasing down the screen.
export interface Grip { x: number; y: number }
export interface WheelInput { steer: number; throttle: number; brake: number }

export function palmCenter(points: Grip[]): Grip {
  // Knuckles and wrist are more stable than finger tips when gripping a wheel.
  let x = 0, y = 0;
  for (const i of [0, 5, 9, 13, 17]) {
    x += points[i].x;
    y += points[i].y;
  }
  return { x: 1 - x / 5, y: y / 5 };
}

const clamp = (x: number) => Math.max(0, Math.min(x, 1));

export class HandWheel {
  private span = 0;
  private neutral = 0;
  private start = -1;
  private seen = -Infinity;
  private braking = false;
  private target = 0;
  private lastTick = -1;
  private output = { steer: 0, throttle: 0, brake: 0 };
  angle = 0;
  progress = 0;
  hint = 'Show both hands';
  get brakeHeld() { return this.braking; }
  get ready() { return this.span > 0; }

  reset() {
    this.span = this.neutral = this.progress = this.angle = this.target = 0;
    this.seen = -Infinity;
    this.lastTick = this.start = -1;
    this.braking = false;
    this.hint = 'Show both hands';
    this.output.steer = this.output.throttle = this.output.brake = 0;
  }

  // Inference order and handedness can flip between detections. Use geometry instead.
  observe(grips: Grip[], aspect: number, time: number) {
    if (grips.length !== 2) return this.interrupt('Show both hands');
    const [left, right] = grips[0].x < grips[1].x ? grips : [grips[1], grips[0]];
    const dx = right.x - left.x, dy = (right.y - left.y) / aspect;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || dx < .095 || distance < .135)
      return this.interrupt('Move hands apart');
    const degrees = Math.atan2(dy, dx) * (180 / Math.PI);
    if (!this.ready) {
      if (distance < .29) return this.interrupt('Move hands apart');
      if (Math.abs(degrees) > 12) return this.interrupt('Level both hands');
      if (this.start < 0 || time - this.seen > 300 || Math.abs(degrees - this.neutral) > 5) {
        this.start = time;
        this.neutral = degrees;
      }
      this.neutral += .2 * (degrees - this.neutral);
      this.seen = time;
      this.hint = 'Hold steady';
      this.progress = clamp((time - this.start) / 950);
      if (this.progress === 1) this.span = distance;
      return;
    }
    const angle = Math.max(-65, Math.min(65, degrees - this.neutral));
    const turn = clamp((Math.abs(angle) - 2.7) / 45);
    this.angle = angle;
    this.target = Math.sign(angle) * turn * (.59 + .41 * turn);
    // Squeeze to brake. A separate release threshold prevents throttle chatter.
    this.braking = distance < this.span * (this.braking ? .78 : .65);
    this.seen = time;
  }

  private interrupt(message: string) {
    if (this.ready) return;
    this.hint = message;
    this.start = -1;
    this.progress = 0;
  }

  lost(now: number) { return now - this.seen > 225; }
  needsAlignment(now: number) { return this.ready && now - this.seen > 1250; }

  // Sample at display rate. Never replay missed frames or latch the last steering
  // command if the camera freezes, the model stalls, or either hand disappears.
  sample(now: number): WheelInput {
    const dt = this.lastTick < 0 ? 16 : Math.max(0, Math.min(90, now - this.lastTick));
    this.lastTick = now;
    const active = this.ready && !this.lost(now);
    const goal = active ? this.target : 0;
    const diff = goal - this.output.steer;
    const tau = Math.abs(diff) > .24 ? 39 : 64;
    this.output.steer += diff * (1 - Math.exp(-dt / tau));
    if (Math.abs(this.output.steer) < .002 && !goal) this.output.steer = 0;
    this.output.throttle = active && !this.braking ? 1 : 0;
    this.output.brake = active && this.braking ? 1 : 0;
    return this.output;
  }
}
