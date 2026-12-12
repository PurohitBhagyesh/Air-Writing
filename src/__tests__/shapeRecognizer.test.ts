import { describe, expect, it } from 'vitest';
import {
  recognizeGeometricShape,
  refineFreehandPoints,
} from '../drawing/shapeRecognizer';
import {
  appendStrokePoint,
  beginStroke,
  createInitialStrokeState,
  endStroke,
} from '../drawing/strokeEngine';

describe('shapeRecognizer', () => {
  it('snaps a noisy straight stroke into a crisp 2-point line', () => {
    const pts = Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      return {
        x: 0.2 + 0.5 * t,
        y: 0.4 + (i % 2 === 0 ? 0.004 : -0.004),
      };
    });
    const res = recognizeGeometricShape(pts, 16 / 9);
    expect(res.shapeKind).toBe('line');
    expect(res.points).toHaveLength(2);
    expect(res.points[0].x).toBeCloseTo(0.2, 4);
    expect(res.points[1].x).toBeCloseTo(0.7, 4);
  });

  it('snaps a visually round loop on 16:9 into a mathematically circular closed path', () => {
    const aspect = 16 / 9;
    const radius = 0.18;
    const pts = Array.from({ length: 32 }, (_, i) => {
      const angle = (i / 31) * Math.PI * 2;
      const jitter = (i % 3 === 0 ? 0.008 : -0.006);
      return {
        x: 0.5 + ((Math.cos(angle) * (radius + jitter)) / aspect),
        y: 0.5 + Math.sin(angle) * (radius + jitter),
      };
    });
    const res = recognizeGeometricShape(pts, aspect);
    expect(res.shapeKind).toBe('circle');
    expect(res.points.length).toBeGreaterThanOrEqual(40);
  });

  it('snaps a rough 3-sided closed stroke into a triangle', () => {
    const aspect = 16 / 9;
    const v1 = { x: 0.5, y: 0.2 };
    const v2 = { x: 0.35, y: 0.7 };
    const v3 = { x: 0.65, y: 0.7 };
    const segment = (a: typeof v1, b: typeof v1, steps = 6) =>
      Array.from({ length: steps }, (_, i) => ({
        x: a.x + ((b.x - a.x) * i) / steps,
        y: a.y + ((b.y - a.y) * i) / steps,
      }));
    const pts = [...segment(v1, v2), ...segment(v2, v3), ...segment(v3, v1), { ...v1 }];
    const res = recognizeGeometricShape(pts, aspect);
    expect(res.shapeKind).toBe('triangle');
    expect(res.points).toHaveLength(4);
  });

  it('snaps a rough 4-sided box into a square or rectangle', () => {
    const aspect = 1;
    const corners = [
      { x: 0.25, y: 0.25 },
      { x: 0.65, y: 0.25 },
      { x: 0.65, y: 0.65 },
      { x: 0.25, y: 0.65 },
    ];
    const segment = (a: typeof corners[0], b: typeof corners[0], steps = 5) =>
      Array.from({ length: steps }, (_, i) => ({
        x: a.x + ((b.x - a.x) * i) / steps,
        y: a.y + ((b.y - a.y) * i) / steps,
      }));
    const pts = [
      ...segment(corners[0], corners[1]),
      ...segment(corners[1], corners[2]),
      ...segment(corners[2], corners[3]),
      ...segment(corners[3], corners[0]),
      { ...corners[0] },
    ];
    const res = recognizeGeometricShape(pts, aspect);
    expect(res.shapeKind).toBe('square');
    expect(res.points).toHaveLength(5);
  });

  it('snaps strokes automatically when strokeEngine ends in shape mode', () => {
    let state = createInitialStrokeState();
    state = beginStroke(state, { x: 0.2, y: 0.5 }, { color: '#22d3ee', size: 10 });
    for (let i = 1; i <= 8; i += 1) {
      state = appendStrokePoint(state, { x: 0.2 + i * 0.06, y: 0.502 });
    }
    state = endStroke(state, 'hand1', { mode: 'shape', aspectRatio: 16 / 9 });
    expect(state.strokes).toHaveLength(1);
    expect(state.strokes[0].shapeKind).toBe('line');
    expect(state.strokes[0].points).toHaveLength(2);
  });

  it('recognizes Arrow, Diamond, Pentagon, Hexagon, and Star shapes', () => {
    // 1. Arrow: straight shaft + return hook
    const arrowPts = [
      { x: 0.2, y: 0.5 },
      { x: 0.35, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.65, y: 0.5 },
      { x: 0.57, y: 0.43 },
    ];
    const arrowRes = recognizeGeometricShape(arrowPts, 1);
    expect(arrowRes.shapeKind).toBe('arrow');
    expect(arrowRes.points).toHaveLength(5);

    // 2. Diamond: 4 diagonal vertices
    const diamondCorners = [
      { x: 0.5, y: 0.2 },
      { x: 0.7, y: 0.5 },
      { x: 0.5, y: 0.8 },
      { x: 0.3, y: 0.5 },
      { x: 0.5, y: 0.2 },
    ];
    const diamondPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 4; i += 1) {
      const a = diamondCorners[i];
      const b = diamondCorners[i + 1];
      for (let s = 0; s < 5; s += 1) {
        diamondPts.push({ x: a.x + ((b.x - a.x) * s) / 5, y: a.y + ((b.y - a.y) * s) / 5 });
      }
    }
    diamondPts.push(diamondCorners[0]);
    expect(recognizeGeometricShape(diamondPts, 1).shapeKind).toBe('diamond');

    // 3. Pentagon (5 corners) & Hexagon (6 corners)
    const makePoly = (sides: number) => {
      const verts = Array.from({ length: sides + 1 }, (_, i) => {
        const ang = -Math.PI / 2 + ((i % sides) / sides) * Math.PI * 2;
        return { x: 0.5 + Math.cos(ang) * 0.25, y: 0.5 + Math.sin(ang) * 0.25 };
      });
      const out: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < sides; i += 1) {
        for (let s = 0; s < 4; s += 1) {
          out.push({
            x: verts[i].x + ((verts[i + 1].x - verts[i].x) * s) / 4,
            y: verts[i].y + ((verts[i + 1].y - verts[i].y) * s) / 4,
          });
        }
      }
      out.push(verts[0]);
      return out;
    };
    expect(recognizeGeometricShape(makePoly(5), 1).shapeKind).toBe('pentagon');
    expect(recognizeGeometricShape(makePoly(6), 1).shapeKind).toBe('hexagon');

    // 4. Star (10 alternating outer/inner peaks)
    const starPts = Array.from({ length: 11 }, (_, i) => {
      const idx = i % 10;
      const r = idx % 2 === 0 ? 0.28 : 0.11;
      const ang = -Math.PI / 2 + (idx / 10) * Math.PI * 2;
      return { x: 0.5 + Math.cos(ang) * r, y: 0.5 + Math.sin(ang) * r };
    });
    expect(recognizeGeometricShape(starPts, 1).shapeKind).toBe('star');
  });

  it('always converts ambiguous gestures or discards tiny taps in strict Shape mode', () => {
    // Tiny single-tap jitter -> discarded (null, 0 points)
    let state = createInitialStrokeState();
    state = beginStroke(state, { x: 0.5, y: 0.5 }, { color: '#22d3ee', size: 10 });
    state = endStroke(state, 'hand1', { mode: 'shape', aspectRatio: 1 });
    expect(state.strokes).toHaveLength(0);

    // Messy open wiggle -> converts cleanly to a straight line
    const wiggle = [
      { x: 0.2, y: 0.3 },
      { x: 0.3, y: 0.38 },
      { x: 0.45, y: 0.26 },
      { x: 0.65, y: 0.42 },
    ];
    const converted = recognizeGeometricShape(wiggle, 1, true);
    expect(converted.shapeKind).toBe('line');
    expect(converted.points).toHaveLength(2);
  });
});

describe('refineFreehandPoints', () => {
  it('smooths curve jitter while preserving sharp right-angle corners', () => {
    const lStroke = [
      { x: 0.2, y: 0.2 },
      { x: 0.2, y: 0.4 },
      { x: 0.2, y: 0.6 },
      { x: 0.4, y: 0.6 },
      { x: 0.5, y: 0.6 },
    ];
    const refined = refineFreehandPoints(lStroke);
    // Corner at (0.2, 0.6) has 90-degree turn -> kept exact!
    expect(refined[2]).toEqual({ x: 0.2, y: 0.6 });
  });
});
