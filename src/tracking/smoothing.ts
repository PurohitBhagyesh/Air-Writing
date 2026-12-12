import type { Point } from './types';

export interface OneEuroOptions {
  /** Minimum cutoff frequency in Hz. Lower values reduce slow-movement jitter. */
  minCutoff?: number;
  /** Speed coefficient. Higher values reduce lag during fast strokes. */
  beta?: number;
  /** Cutoff frequency for derivative smoothing in Hz. */
  dCutoff?: number;
}

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

function exponentialSmooth(alpha: number, current: number, previous: number): number {
  return alpha * current + (1 - alpha) * previous;
}

/**
 * 1D One Euro Filter for low-jitter, low-latency signal smoothing.
 */
export class OneEuroFilter1D {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  private initialized = false;
  private prevValue = 0;
  private prevDerivative = 0;
  private prevTimestampMs = 0;

  constructor(options: OneEuroOptions = {}) {
    this.minCutoff = options.minCutoff ?? 1.4;
    this.beta = options.beta ?? 0.08;
    this.dCutoff = options.dCutoff ?? 1.0;
  }

  filter(value: number, timestampMs: number): number {
    if (!Number.isFinite(value)) {
      return this.initialized ? this.prevValue : 0;
    }

    if (!this.initialized) {
      this.initialized = true;
      this.prevValue = value;
      this.prevDerivative = 0;
      this.prevTimestampMs = timestampMs;
      return value;
    }

    const rawDt = (timestampMs - this.prevTimestampMs) / 1000;
    // Clamp dt so duplicate timestamps or tab pauses remain numerically stable.
    const te = rawDt > 0.0001 && rawDt < 1 ? rawDt : 1 / 60;
    this.prevTimestampMs = timestampMs;

    const aD = smoothingFactor(te, this.dCutoff);
    const derivative = (value - this.prevValue) / te;
    const smoothDerivative = exponentialSmooth(aD, derivative, this.prevDerivative);

    const cutoff = this.minCutoff + this.beta * Math.abs(smoothDerivative);
    const a = smoothingFactor(te, cutoff);
    const filtered = exponentialSmooth(a, value, this.prevValue);

    this.prevValue = filtered;
    this.prevDerivative = smoothDerivative;
    return filtered;
  }

  reset(): void {
    this.initialized = false;
    this.prevValue = 0;
    this.prevDerivative = 0;
    this.prevTimestampMs = 0;
  }
}

/**
 * 2D One Euro Filter for smoothing fingertip coordinates across frames.
 */
export class PointSmoother {
  private readonly xFilter: OneEuroFilter1D;
  private readonly yFilter: OneEuroFilter1D;

  constructor(options: OneEuroOptions = {}) {
    this.xFilter = new OneEuroFilter1D(options);
    this.yFilter = new OneEuroFilter1D(options);
  }

  smooth(point: Point, timestampMs: number): Point {
    return {
      x: this.xFilter.filter(point.x, timestampMs),
      y: this.yFilter.filter(point.y, timestampMs),
    };
  }

  reset(): void {
    this.xFilter.reset();
    this.yFilter.reset();
  }
}
