import type { Point } from './types';

export interface OneEuroOptions {
  /** Minimum cutoff frequency in Hz. Lower values reduce slow-movement jitter. */
  minCutoff?: number;
  /** Speed coefficient. Higher values reduce lag during fast strokes. */
  beta?: number;
  /** Cutoff frequency for derivative smoothing in Hz. */
  dCutoff?: number;
  /** Normalized radial micro-tremor deadzone to keep resting cursors rock steady. */
  deadzone?: number;
  /** Single-frame normalized distance above which a transient teleport spike is held for 1 confirmation frame. */
  outlierThreshold?: number;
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
 * Coupled 2D One Euro Filter using isotropic radial speed, subtle tremor deadzone,
 * and single-frame outlier protection so air handwriting feels fluid and razor-steady.
 */
export class PointSmoother {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private readonly deadzone: number;
  private readonly outlierThreshold: number;

  private initialized = false;
  private prevFiltered: Point = { x: 0, y: 0 };
  private prevRaw: Point = { x: 0, y: 0 };
  private prevDx = 0;
  private prevDy = 0;
  private prevTimestampMs = 0;
  private pendingOutlier: Point | null = null;

  constructor(options: OneEuroOptions = {}) {
    this.minCutoff = options.minCutoff ?? 1.15;
    this.beta = options.beta ?? 14.0;
    this.dCutoff = options.dCutoff ?? 1.2;
    this.deadzone = options.deadzone ?? 0.00075;
    this.outlierThreshold = options.outlierThreshold ?? 0.22;
  }

  smooth(point: Point, timestampMs: number): Point {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      return this.initialized ? { ...this.prevFiltered } : { x: 0, y: 0 };
    }

    if (!this.initialized) {
      this.initialized = true;
      this.prevFiltered = { x: point.x, y: point.y };
      this.prevRaw = { x: point.x, y: point.y };
      this.prevDx = 0;
      this.prevDy = 0;
      this.prevTimestampMs = timestampMs;
      this.pendingOutlier = null;
      return { x: point.x, y: point.y };
    }

    const rawDt = (timestampMs - this.prevTimestampMs) / 1000;
    const te = rawDt > 0.0001 && rawDt < 1 ? rawDt : 1 / 60;
    this.prevTimestampMs = timestampMs;

    const jumpDist = Math.hypot(point.x - this.prevRaw.x, point.y - this.prevRaw.y);
    if (this.outlierThreshold > 0 && jumpDist > this.outlierThreshold) {
      if (
        this.pendingOutlier &&
        Math.hypot(point.x - this.pendingOutlier.x, point.y - this.pendingOutlier.y) <=
          this.outlierThreshold
      ) {
        // Confirmed real fast relocation across consecutive frames: snap cleanly to avoid trailing smear.
        this.prevFiltered = { x: point.x, y: point.y };
        this.prevRaw = { x: point.x, y: point.y };
        this.prevDx = 0;
        this.prevDy = 0;
        this.pendingOutlier = null;
        return { x: point.x, y: point.y };
      }

      this.pendingOutlier = { x: point.x, y: point.y };
      return { ...this.prevFiltered };
    }

    this.pendingOutlier = null;
    this.prevRaw = { x: point.x, y: point.y };

    // Apply progressive quadratic attenuation only inside the sub-pixel micro-tremor radius.
    let targetX = point.x;
    let targetY = point.y;
    if (this.deadzone > 0) {
      const deltaFromFiltered = Math.hypot(
        point.x - this.prevFiltered.x,
        point.y - this.prevFiltered.y
      );
      if (deltaFromFiltered < this.deadzone) {
        const weight = (deltaFromFiltered / this.deadzone) ** 2;
        targetX = this.prevFiltered.x + (point.x - this.prevFiltered.x) * weight;
        targetY = this.prevFiltered.y + (point.y - this.prevFiltered.y) * weight;
      }
    }

    const aD = smoothingFactor(te, this.dCutoff);
    const vx = (targetX - this.prevFiltered.x) / te;
    const vy = (targetY - this.prevFiltered.y) / te;
    const smoothVx = exponentialSmooth(aD, vx, this.prevDx);
    const smoothVy = exponentialSmooth(aD, vy, this.prevDy);

    const radialSpeed = Math.hypot(smoothVx, smoothVy);
    const cutoff = this.minCutoff + this.beta * radialSpeed;
    const alpha = smoothingFactor(te, cutoff);

    const nextX = exponentialSmooth(alpha, targetX, this.prevFiltered.x);
    const nextY = exponentialSmooth(alpha, targetY, this.prevFiltered.y);

    this.prevFiltered = { x: nextX, y: nextY };
    this.prevDx = smoothVx;
    this.prevDy = smoothVy;
    return { x: nextX, y: nextY };
  }

  reset(): void {
    this.initialized = false;
    this.prevFiltered = { x: 0, y: 0 };
    this.prevRaw = { x: 0, y: 0 };
    this.prevDx = 0;
    this.prevDy = 0;
    this.prevTimestampMs = 0;
    this.pendingOutlier = null;
  }
}
