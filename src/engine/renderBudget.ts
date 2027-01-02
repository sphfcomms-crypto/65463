import type { GraphicsTier } from '../state/store';

// Fixed steps keep framebuffer allocations rare. Recover much more slowly
// than we back off, so a bend with dense scenery cannot cause oscillation.
const steps = [1, 0.86, 0.73, 0.62];

export class RenderBudget {
  private level = 0;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private stableSeconds = 0;
  constructor(readonly mobile: boolean, readonly constrained = false) {
    this.reset();
  }

  get economical() {
    return this.level >= 2;
  }

  get skipPost() {
    return this.level === steps.length - 1;
  }

  get scale() {
    return steps[this.level];
  }

  width(cssWidth: number, cssHeight: number, dpr: number, tier: GraphicsTier) {
    const cap = this.mobile
      ? { ultra: 1152, high: 960, medium: 800 }
      : { ultra: 2304, high: 1632, medium: 1210 };
    const pixels =
      Math.min(cssWidth, (cssHeight * 16) / 9) * Math.min(dpr, this.mobile ? 1.65 : 1.5);
    const floor = this.mobile ? 512 : 688;
    return Math.round(Math.max(floor, Math.min(pixels, cap[tier]) * this.scale) / 16) * 16;
  }

  reset() {
    this.level = this.constrained ? 2 : 0;
    this.elapsed = this.frames = this.slow = this.stableSeconds = 0;
  }

  sample(dt: number) {
    if (dt <= 0 || dt > 0.25) return false;
    this.elapsed += dt;
    this.frames++;
    if (dt > 0.021) this.slow++;
    if (this.elapsed < 0.72 || this.frames < 9) return false;
    const previous = this.level;
    if (this.slow > this.frames * 0.26) {
      this.level = Math.min(steps.length - 1, this.level + 1);
      this.stableSeconds = 0;
    } else if (this.slow <= 1 && this.frames / this.elapsed >= 55) {
      this.stableSeconds += this.elapsed;
      if (this.stableSeconds > 7) {
        this.level = Math.max(0, this.level - 1);
        this.stableSeconds = 0;
      }
    } else this.stableSeconds = 0;
    this.elapsed = this.frames = this.slow = 0;
    return this.level !== previous;
  }
}
