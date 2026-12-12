import { describe, expect, it } from 'vitest';
import { createCameraDisconnectedError, mapCameraError } from '../tracking/cameraErrors';
import { mapVideoLandmarkToCanvas } from '../tracking/coordinates';
import { matchHandsToChannels } from '../tracking/multiHandMatcher';
import { computeNormalizedPinchRatio, PinchDetector } from '../tracking/pinchDetector';
import { PointSmoother } from '../tracking/smoothing';
import type { NormalizedLandmark } from '../tracking/types';

function makeHandLandmarks(
  thumbTip: { x: number; y: number },
  indexTip: { x: number; y: number },
  scale = 1
): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 21 }, () => ({
    x: 0.5,
    y: 0.5,
  }));
  // Wrist (0) to Middle MCP (9) = 0.2 * scale
  landmarks[0] = { x: 0.5, y: 0.5 + 0.1 * scale };
  landmarks[9] = { x: 0.5, y: 0.5 - 0.1 * scale };
  // Index MCP (5) to Pinky MCP (17)
  landmarks[5] = { x: 0.5 - 0.06 * scale, y: 0.5 - 0.08 * scale };
  landmarks[17] = { x: 0.5 + 0.06 * scale, y: 0.5 - 0.08 * scale };
  landmarks[4] = thumbTip;
  landmarks[8] = indexTip;
  return landmarks;
}

describe('mapVideoLandmarkToCanvas', () => {
  it('mirrors X horizontally when video and container share aspect ratio', () => {
    const mapped = mapVideoLandmarkToCanvas(
      { x: 0.25, y: 0.4 },
      { width: 1280, height: 720 },
      { width: 1280, height: 720 }
    );
    expect(mapped.x).toBeCloseTo(0.75, 5);
    expect(mapped.y).toBeCloseTo(0.4, 5);
  });

  it('accounts for horizontal object-fit: cover cropping on narrow viewports', () => {
    // 16:9 video (1600x900) inside a 900x900 square container:
    // scale = 1.0, renderedWidth = 1600, cropOffsetX = 350.
    // Raw x = 0.25 -> mirrored = 0.75 -> pixelX = 0.75 * 1600 - 350 = 850 -> 850 / 900
    const mapped = mapVideoLandmarkToCanvas(
      { x: 0.25, y: 0.5 },
      { width: 1600, height: 900 },
      { width: 900, height: 900 },
      { mirror: true, fit: 'cover' }
    );
    expect(mapped.x).toBeCloseTo(850 / 900, 5);
    expect(mapped.y).toBeCloseTo(0.5, 5);
  });

  it('accounts for vertical object-fit: cover cropping on wide containers', () => {
    // 4:3 video (800x600) inside a 1600x900 container:
    // scale = 2.0, renderedHeight = 1200, cropOffsetY = 150.
    // Raw y = 0.5 -> pixelY = 0.5 * 1200 - 150 = 450 -> 0.5
    // Raw y = 0.25 -> pixelY = 0.25 * 1200 - 150 = 150 -> 150 / 900
    const mapped = mapVideoLandmarkToCanvas(
      { x: 0.5, y: 0.25 },
      { width: 800, height: 600 },
      { width: 1600, height: 900 },
      { mirror: true, fit: 'cover' }
    );
    expect(mapped.x).toBeCloseTo(0.5, 5);
    expect(mapped.y).toBeCloseTo(150 / 900, 5);
  });
});

describe('PointSmoother', () => {
  it('dampens high-frequency jitter around a stationary point', () => {
    const smoother = new PointSmoother({ minCutoff: 1.2, beta: 0.05 });
    const noisyOffsets = [0.02, -0.02, 0.018, -0.018, 0.015, -0.015];
    let last = { x: 0.5, y: 0.5 };
    noisyOffsets.forEach((offset, idx) => {
      last = smoother.smooth({ x: 0.5 + offset, y: 0.5 - offset }, idx * 16);
    });
    expect(Math.abs(last.x - 0.5)).toBeLessThan(0.015);
    expect(Math.abs(last.y - 0.5)).toBeLessThan(0.015);
  });

  it('resets state cleanly so reacquired hands do not pull toward the old position', () => {
    const smoother = new PointSmoother();
    smoother.smooth({ x: 0.1, y: 0.1 }, 0);
    smoother.smooth({ x: 0.1, y: 0.1 }, 16);

    smoother.reset();
    const reacquired = smoother.smooth({ x: 0.85, y: 0.75 }, 3000);
    expect(reacquired.x).toBeCloseTo(0.85, 5);
    expect(reacquired.y).toBeCloseTo(0.75, 5);
  });

  it('rejects single-frame outlier spikes without yanking the brush', () => {
    const smoother = new PointSmoother({ outlierThreshold: 0.2 });
    smoother.smooth({ x: 0.3, y: 0.5 }, 0);
    smoother.smooth({ x: 0.31, y: 0.5 }, 16);

    // 1-frame MediaPipe teleport spike
    const spiked = smoother.smooth({ x: 0.85, y: 0.5 }, 32);
    expect(spiked.x).toBeLessThan(0.35);

    // Next frame returns to true hand path
    const recovered = smoother.smooth({ x: 0.32, y: 0.5 }, 48);
    expect(recovered.x).toBeCloseTo(0.315, 1);
  });

  it('tracks rapid intentional strokes with low lag under radial speed scaling', () => {
    const smoother = new PointSmoother({ minCutoff: 1.05, beta: 16.0 });
    smoother.smooth({ x: 0.1, y: 0.5 }, 0);
    let last = { x: 0.1, y: 0.5 };
    for (let i = 1; i <= 5; i += 1) {
      last = smoother.smooth({ x: 0.1 + i * 0.08, y: 0.5 }, i * 16);
    }
    expect(last.x).toBeGreaterThan(0.46);
  });
});

describe('PinchDetector', () => {
  it('normalizes pinch distance by hand size', () => {
    // Small hand (distant) vs large hand (close) with identical proportional pinch
    const smallHand = makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.525, y: 0.4 }, 0.5);
    const largeHand = makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.55, y: 0.4 }, 1.0);

    const smallRatio = computeNormalizedPinchRatio(smallHand);
    const largeRatio = computeNormalizedPinchRatio(largeHand);
    expect(smallRatio).not.toBeNull();
    expect(largeRatio).not.toBeNull();
    expect(smallRatio!).toBeCloseTo(largeRatio!, 5);
  });

  it('uses hysteresis so release threshold is higher than pinch-start threshold', () => {
    const detector = new PinchDetector({
      startThreshold: 0.34,
      endThreshold: 0.48,
      ratioSmoothing: 1,
    });

    // Open hand (ratio = 0.6) -> hovering
    const open = detector.update(makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.62, y: 0.4 }));
    expect(open.isPinching).toBe(false);

    // Mid zone (ratio = 0.4) -> remains hovering because startThreshold is 0.34
    const midHover = detector.update(makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.58, y: 0.4 }));
    expect(midHover.isPinching).toBe(false);

    // Pinched (ratio = 0.25 <= 0.34) -> starts drawing
    const pinched = detector.update(makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.55, y: 0.4 }));
    expect(pinched.isPinching).toBe(true);

    // Mid zone again (ratio = 0.4 < 0.48) -> stays drawing (no chatter)
    const midDraw = detector.update(makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.58, y: 0.4 }));
    expect(midDraw.isPinching).toBe(true);

    // Released (ratio = 0.55 >= 0.48) -> lifts brush
    const released = detector.update(makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.61, y: 0.4 }));
    expect(released.isPinching).toBe(false);
  });

  it('resets pinch state immediately when tracking drops', () => {
    const detector = new PinchDetector({ ratioSmoothing: 1 });
    detector.update(makeHandLandmarks({ x: 0.5, y: 0.4 }, { x: 0.54, y: 0.4 }));
    expect(detector.isPinching).toBe(true);

    const dropped = detector.update(null);
    expect(dropped.isPinching).toBe(false);
    expect(detector.isPinching).toBe(false);
  });
});

describe('mapCameraError', () => {
  it('maps NotAllowedError to permission-denied with recovery instructions', () => {
    const info = mapCameraError(new DOMException('Permission denied', 'NotAllowedError'));
    expect(info.kind).toBe('permission-denied');
    expect(info.recoveryHint.toLowerCase()).toContain('allow');
  });

  it('maps NotFoundError to no-camera', () => {
    const info = mapCameraError(new DOMException('Requested device not found', 'NotFoundError'));
    expect(info.kind).toBe('no-camera');
    expect(info.title.toLowerCase()).toContain('no camera');
  });

  it('creates a helpful camera-disconnected recovery error', () => {
    const info = createCameraDisconnectedError();
    expect(info.kind).toBe('camera-disconnected');
    expect(info.title).toContain('Camera disconnected');
    expect(info.message.toLowerCase()).toContain('preserved');
  });
});

describe('matchHandsToChannels', () => {
  it('keeps channel assignments stable even when detector array order swaps', () => {
    const first = matchHandsToChannels(
      [
        { index: 0, anchor: { x: 0.2, y: 0.5 } },
        { index: 1, anchor: { x: 0.8, y: 0.5 } },
      ],
      { hand1: null, hand2: null }
    );
    expect(first).toEqual({ hand1: 0, hand2: 1 });

    // Next frame swaps index 0 and index 1 in the array.
    const swapped = matchHandsToChannels(
      [
        { index: 0, anchor: { x: 0.79, y: 0.51 } },
        { index: 1, anchor: { x: 0.21, y: 0.49 } },
      ],
      { hand1: { x: 0.2, y: 0.5 }, hand2: { x: 0.8, y: 0.5 } }
    );
    expect(swapped).toEqual({ hand1: 1, hand2: 0 });
  });

  it('keeps remaining hand in its original channel when the other hand leaves', () => {
    const remaining = matchHandsToChannels(
      [{ index: 0, anchor: { x: 0.81, y: 0.5 } }],
      { hand1: { x: 0.2, y: 0.5 }, hand2: { x: 0.8, y: 0.5 } }
    );
    expect(remaining).toEqual({ hand1: null, hand2: 0 });
  });
});
