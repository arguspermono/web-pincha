/**
 * Hybrid One-Euro + Exponential Moving Average (EMA) Smoother.
 * Reduces hand-tracking micro-jitter during precision drawing while remaining snappy on fast sweeps.
 */
class LowPassFilter {
  private y: number | null = null;

  filter(value: number, alpha: number): number {
    if (this.y === null) {
      this.y = value;
      return value;
    }
    this.y = alpha * value + (1 - alpha) * this.y;
    return this.y;
  }

  reset(): void {
    this.y = null;
  }
}

export class OneEuroFilter1D {
  private readonly xFilter = new LowPassFilter();
  private readonly dxFilter = new LowPassFilter();
  private lastTime: number | null = null;
  private lastRaw: number | null = null;

  constructor(
    private minCutoff = 1.15,
    private beta = 0.045,
    private dCutoff = 1.0
  ) {}

  setParameters(minCutoff: number, beta: number): void {
    this.minCutoff = minCutoff;
    this.beta = beta;
  }

  private computeAlpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(0.001, dt));
  }

  filter(value: number, timestampMs: number): number {
    if (this.lastTime === null || this.lastRaw === null) {
      this.lastTime = timestampMs;
      this.lastRaw = value;
      return this.xFilter.filter(value, 1.0);
    }

    const dt = Math.max(0.004, (timestampMs - this.lastTime) / 1000);
    this.lastTime = timestampMs;

    const dx = (value - this.lastRaw) / dt;
    this.lastRaw = value;

    const edx = this.dxFilter.filter(dx, this.computeAlpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, this.computeAlpha(cutoff, dt));
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTime = null;
    this.lastRaw = null;
  }
}

export class PointerSmoother2D {
  private readonly filterX = new OneEuroFilter1D();
  private readonly filterY = new OneEuroFilter1D();
  private emaX: number | null = null;
  private emaY: number | null = null;

  /**
   * @param smoothingFactor 0.08 (heavy smoothing) .. 0.85 (very responsive)
   */
  filter(
    rawX: number,
    rawY: number,
    smoothingFactor: number,
    timestampMs: number
  ): { x: number; y: number } {
    const clamped = Math.max(0.08, Math.min(0.95, smoothingFactor));
    // Map smoothingFactor to One-Euro minCutoff (0.45 .. 3.8) and EMA blend
    const minCutoff = 0.45 + clamped * 3.35;
    const beta = 0.02 + clamped * 0.08;
    this.filterX.setParameters(minCutoff, beta);
    this.filterY.setParameters(minCutoff, beta);

    const euroX = this.filterX.filter(rawX, timestampMs);
    const euroY = this.filterY.filter(rawY, timestampMs);

    if (this.emaX === null || this.emaY === null) {
      this.emaX = euroX;
      this.emaY = euroY;
      return { x: euroX, y: euroY };
    }

    this.emaX = this.emaX + clamped * (euroX - this.emaX);
    this.emaY = this.emaY + clamped * (euroY - this.emaY);

    return { x: this.emaX, y: this.emaY };
  }

  reset(): void {
    this.filterX.reset();
    this.filterY.reset();
    this.emaX = null;
    this.emaY = null;
  }
}
