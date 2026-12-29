import type { StrokePoint } from '../types/document';

/**
 * Pulled-string + EMA Stroke Stabilizer with velocity-based pressure simulation
 * Inspired by Procreate StreamLine & Lazy Nezumi.
 */
export class StrokeStabilizer {
  private lastPoint: StrokePoint | null = null;
  private smoothedX = 0;
  private smoothedY = 0;
  private smoothedPressure = 0.75;

  reset(): void {
    this.lastPoint = null;
    this.smoothedPressure = 0.75;
  }

  /**
   * Stabilizes raw canvas coordinate and computes velocity-derived pressure.
   * @param x Raw canvas X
   * @param y Raw canvas Y
   * @param stabilizerLevel 0..100 (0 = raw, 100 = heavy stabilization)
   * @param simulatePressure Whether velocity modulates stroke thickness
   * @param timestamp Performance timestamp (ms)
   */
  process(
    x: number,
    y: number,
    stabilizerLevel: number,
    simulatePressure: boolean,
    timestamp: number
  ): StrokePoint {
    if (!this.lastPoint) {
      this.smoothedX = x;
      this.smoothedY = y;
      this.smoothedPressure = simulatePressure ? 0.65 : 1.0;
      const initial: StrokePoint = {
        x,
        y,
        pressure: this.smoothedPressure,
        t: timestamp,
      };
      this.lastPoint = initial;
      return initial;
    }

    // Map stabilizer 0..100 to alpha 1.0 .. 0.10
    const normalized = Math.max(0, Math.min(100, stabilizerLevel)) / 100;
    const alpha = 1 - normalized * 0.88;

    // Lazy string deadzone up to 8px at high stabilizer levels
    const stringRadius = normalized * 7.5;
    const dxRaw = x - this.smoothedX;
    const dyRaw = y - this.smoothedY;
    const distRaw = Math.hypot(dxRaw, dyRaw);

    if (distRaw > stringRadius) {
      const pullDist = distRaw - stringRadius;
      const targetX = this.smoothedX + (dxRaw / (distRaw || 1)) * pullDist;
      const targetY = this.smoothedY + (dyRaw / (distRaw || 1)) * pullDist;
      this.smoothedX = this.smoothedX + alpha * (targetX - this.smoothedX);
      this.smoothedY = this.smoothedY + alpha * (targetY - this.smoothedY);
    } else if (stabilizerLevel < 10) {
      this.smoothedX = x;
      this.smoothedY = y;
    }

    const dt = Math.max(4, timestamp - this.lastPoint.t);
    const moveDist = Math.hypot(
      this.smoothedX - this.lastPoint.x,
      this.smoothedY - this.lastPoint.y
    );
    const velocity = moveDist / dt; // px per ms

    let targetPressure = 1.0;
    if (simulatePressure) {
      // Slower deliberate stroke -> fuller pressure; quick flick -> tapered thinner stroke
      const speedFactor = Math.min(1, velocity / 1.8);
      targetPressure = 1.12 - speedFactor * 0.68;
      targetPressure = Math.max(0.25, Math.min(1.15, targetPressure));
    }

    this.smoothedPressure =
      this.smoothedPressure * 0.72 + targetPressure * 0.28;

    const next: StrokePoint = {
      x: Number(this.smoothedX.toFixed(2)),
      y: Number(this.smoothedY.toFixed(2)),
      pressure: Number(this.smoothedPressure.toFixed(3)),
      t: timestamp,
    };
    this.lastPoint = next;
    return next;
  }

  /** Flush final endpoint on pointer release so stroke reaches exact cursor release spot */
  flushEnd(x: number, y: number, simulatePressure: boolean, timestamp: number): StrokePoint {
    const endPressure = simulatePressure
      ? Math.max(0.2, this.smoothedPressure * 0.78)
      : 1.0;
    const pt: StrokePoint = {
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      pressure: Number(endPressure.toFixed(3)),
      t: timestamp,
    };
    this.reset();
    return pt;
  }
}

export function snapCoordinate(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 1) return value;
  return Math.round(value / gridSize) * gridSize;
}

/**
 * Light radial simplification to avoid storing redundant sub-pixel duplicate points
 * while preserving smooth Bezier fidelity.
 */
export function simplifyStrokePoints(points: StrokePoint[], minDistance = 1.1): StrokePoint[] {
  if (points.length <= 2) return points;
  const first = points[0];
  if (!first) return points;
  const result: StrokePoint[] = [first];
  let prev = first;

  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    if (!curr) continue;
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minDistance) {
      result.push(curr);
      prev = curr;
    }
  }

  const last = points[points.length - 1];
  if (last) {
    result.push(last);
  }
  return result;
}
