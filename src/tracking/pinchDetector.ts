import type { NormalizedLandmark, VideoDimensions } from './types';

export const HAND_LANDMARK = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  PINKY_MCP: 17,
} as const;

export interface PinchDetectorOptions {
  /** Normalized pinch distance ratio below which a pinch starts (brush down). */
  startThreshold?: number;
  /** Normalized pinch distance ratio above which a pinch ends (brush up). */
  endThreshold?: number;
  /** Optional EMA factor in (0, 1] applied while engaging/holding a pinch. */
  ratioSmoothing?: number;
  /** Faster EMA factor in (0, 1] applied as fingers open so releases feel crisp with minimal drag. */
  releaseSmoothing?: number;
}

export interface PinchEvaluation {
  isPinching: boolean;
  pinchRatio: number | null;
}

function aspectDistance(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  aspectRatio: number
): number {
  const dx = (a.x - b.x) * aspectRatio;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Computes the thumb-tip to index-tip distance normalized by the hand's palm scale.
 * Accounting for video aspect ratio ensures pinch sensitivity does not depend on 16:9 vs 4:3 frames.
 */
export function computeNormalizedPinchRatio(
  landmarks: readonly NormalizedLandmark[],
  videoDimensions?: VideoDimensions
): number | null {
  if (landmarks.length <= HAND_LANDMARK.PINKY_MCP) {
    return null;
  }

  const wrist = landmarks[HAND_LANDMARK.WRIST];
  const thumbTip = landmarks[HAND_LANDMARK.THUMB_TIP];
  const indexMcp = landmarks[HAND_LANDMARK.INDEX_MCP];
  const indexTip = landmarks[HAND_LANDMARK.INDEX_TIP];
  const middleMcp = landmarks[HAND_LANDMARK.MIDDLE_MCP];
  const pinkyMcp = landmarks[HAND_LANDMARK.PINKY_MCP];

  const aspectRatio =
    videoDimensions && videoDimensions.width > 0 && videoDimensions.height > 0
      ? videoDimensions.width / videoDimensions.height
      : 1;

  const wristToMiddle = aspectDistance(wrist, middleMcp, aspectRatio);
  const palmWidth = aspectDistance(indexMcp, pinkyMcp, aspectRatio);
  // Using the larger palm dimension keeps scale stable even when the hand tilts toward the camera.
  const handScale = Math.max(wristToMiddle, palmWidth * 1.15);

  if (!Number.isFinite(handScale) || handScale < 0.02) {
    return null;
  }

  const pinchDistance = aspectDistance(thumbTip, indexTip, aspectRatio);
  if (!Number.isFinite(pinchDistance)) {
    return null;
  }

  return pinchDistance / handScale;
}

/**
 * Stateful pinch detector using hand-size normalization and hysteresis thresholds
 * so brushing down and lifting up remain crisp without chatter near the boundary.
 */
export class PinchDetector {
  readonly startThreshold: number;
  readonly endThreshold: number;
  private readonly ratioSmoothing: number;
  private readonly releaseSmoothing: number;

  private pinching = false;
  private smoothedRatio: number | null = null;

  constructor(options: PinchDetectorOptions = {}) {
    this.startThreshold = options.startThreshold ?? 0.34;
    this.endThreshold = options.endThreshold ?? 0.48;
    this.ratioSmoothing = options.ratioSmoothing ?? 0.68;
    this.releaseSmoothing = options.releaseSmoothing ?? this.ratioSmoothing;

    if (this.startThreshold >= this.endThreshold) {
      throw new Error('Pinch startThreshold must be strictly smaller than endThreshold.');
    }
  }

  update(
    landmarks: readonly NormalizedLandmark[] | null,
    videoDimensions?: VideoDimensions
  ): PinchEvaluation {
    if (!landmarks) {
      this.reset();
      return { isPinching: false, pinchRatio: null };
    }

    const rawRatio = computeNormalizedPinchRatio(landmarks, videoDimensions);
    if (rawRatio === null) {
      this.reset();
      return { isPinching: false, pinchRatio: null };
    }

    if (this.smoothedRatio === null) {
      this.smoothedRatio = rawRatio;
    } else {
      const alpha =
        this.pinching && rawRatio > this.smoothedRatio
          ? this.releaseSmoothing
          : this.ratioSmoothing;
      this.smoothedRatio = alpha * rawRatio + (1 - alpha) * this.smoothedRatio;
    }

    if (!this.pinching && this.smoothedRatio <= this.startThreshold) {
      this.pinching = true;
    } else if (this.pinching && this.smoothedRatio >= this.endThreshold) {
      this.pinching = false;
    }

    return {
      isPinching: this.pinching,
      pinchRatio: this.smoothedRatio,
    };
  }

  get isPinching(): boolean {
    return this.pinching;
  }

  reset(): void {
    this.pinching = false;
    this.smoothedRatio = null;
  }
}
