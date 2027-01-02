import type { GraphicsTier } from '../state/store';

// Budget the actual 16:9 viewport, independent of the 1920px UI coordinate system.
// Every target is a multiple of 16 so its height is an integer too.
const desktop = [3840, 2880, 1920, 1280];
const handheld = [1920, 1440, 960, 704];
const scale = [1, 0.86, 0.73, 0.62];
const limits = {
  desktop: { ultra: 3840, high: 1920, medium: 1280 },
  handheld: { ultra: 1920, high: 1120, medium: 800 },
};

export class RenderBudget {
  private level = 0;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private stableSeconds = 0;
  private stalls = 0;

  constructor(readonly mobile: boolean, readonly constrained = false) {
    this.reset();
  }

  get economical() {
    return this.level >= 2;
  }

  get skipPost() {
    return this.level === scale.length - 1;
  }

  get scale() {
    return scale[this.level];
  }

  width(cssWidth: number, cssHeight: number, dpr: number, tier: GraphicsTier, maxWidth = 3840) {
    const cap = this.mobile ? limits.handheld : limits.desktop;
    const ceiling = (this.mobile ? handheld : desktop)[this.level];
    const stage = Math.min(cssWidth, cssHeight * 16 / 9);
    // On a standard-density desktop, use the extra pixels to filter fine geometry.
    const density = !this.mobile && tier === 'ultra' && !this.constrained
      ? Math.max(1.2, dpr) : Math.min(dpr, this.mobile && tier === 'ultra' ? 3 : 2);
    // In portrait the race is covered by the rotate-phone prompt.
    const portrait = this.mobile && cssHeight > cssWidth;
    const requested = Math.min(stage * (portrait ? Math.min(1.65, density) : density), cap[tier] ?? cap.high);
    const scaled = Math.max(this.mobile ? 512 : 688, requested * this.scale);
    return Math.min(Math.floor(maxWidth / 16), Math.round(Math.min(scaled, ceiling) / 16)) * 16;
  }

  // Four-sample 4K HDR + depth is an unnecessary VRAM spike. Large buffers
  // and touch screens use the single-pass edge resolve in FinishPass instead.
  samples(tier: GraphicsTier, width: number) {
    return !this.mobile && tier === 'ultra' && this.level === 0 && width <= 2400 ? 4 : 0;
  }

  reset() {
    this.level = this.constrained ? 2 : 0;
    this.elapsed = this.frames = this.slow = this.stableSeconds = this.stalls = 0;
  }

  sample(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    // Ignore an isolated loading pause, but recover if even the first
    // frames at native resolution are too slow to finish a sample window.
    this.stalls = dt > 0.25 ? this.stalls + 1 : 0;
    if (this.stalls) {
      if (this.stalls < 4) return false;
      this.elapsed = this.frames = this.slow = this.stableSeconds = this.stalls = 0;
      if (this.skipPost) return false;
      this.level++;
      return true;
    }
    this.elapsed += dt;
    this.frames++;
    if (dt > 0.021) this.slow++;
    if (this.elapsed < 0.72 || this.frames < 9) return false;
    const previous = this.level;
    const fps = this.frames / this.elapsed;
    if (this.slow > this.frames * .24 || (fps < 49 && this.slow >= 4)) {
      this.level = Math.min(scale.length - 1, this.level + 1);
      this.stableSeconds = 0;
    } else if (this.level && this.slow <= 1 && fps >= 55) {
      this.stableSeconds += this.elapsed;
      if (this.stableSeconds > 7) {
        this.level--;
        this.stableSeconds = 0;
      }
    } else this.stableSeconds = 0;
    this.elapsed = this.frames = this.slow = 0;
    return this.level !== previous;
  }
}
