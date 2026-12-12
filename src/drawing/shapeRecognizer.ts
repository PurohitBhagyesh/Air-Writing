import type { Point, ShapeKind } from '../tracking/types';

export interface RecognizedShapeResult {
  shapeKind: ShapeKind | null;
  points: Point[];
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-12) {
    return dist(p, a);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function rdpSimplify(points: readonly Point[], epsilon: number): Point[] {
  if (points.length <= 2) {
    return points.map((p) => ({ ...p }));
  }

  let maxDist = 0;
  let splitIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i += 1) {
    const d = pointToSegmentDistance(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplify(points.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [{ ...first }, { ...last }];
}

function angleAtVertex(prev: Point, curr: Point, next: Point): number {
  const v1x = prev.x - curr.x;
  const v1y = prev.y - curr.y;
  const v2x = next.x - curr.x;
  const v2y = next.y - curr.y;
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1e-9 || mag2 < 1e-9) return Math.PI;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
  return Math.acos(cos);
}

function simplifyClosedPolygon(points: readonly Point[], diag: number): Point[] {
  const simplified = rdpSimplify(points, diag * 0.075);
  // Drop closing duplicate if near start
  const deduped: Point[] = [];
  for (const pt of simplified) {
    const prev = deduped[deduped.length - 1];
    if (!prev || dist(prev, pt) > diag * 0.09) {
      deduped.push(pt);
    }
  }
  if (deduped.length > 2 && dist(deduped[0], deduped[deduped.length - 1]) <= diag * 0.14) {
    deduped.pop();
  }

  // Filter nearly collinear vertices around the closed loop
  let corners = deduped;
  let changed = true;
  while (changed && corners.length > 3) {
    changed = false;
    const nextCorners: Point[] = [];
    for (let i = 0; i < corners.length; i += 1) {
      const prev = corners[(i - 1 + corners.length) % corners.length];
      const curr = corners[i];
      const next = corners[(i + 1) % corners.length];
      const angleDeg = (angleAtVertex(prev, curr, next) * 180) / Math.PI;
      if (angleDeg > 152) {
        changed = true;
        continue;
      }
      nextCorners.push(curr);
    }
    if (nextCorners.length >= 3) {
      corners = nextCorners;
    } else {
      break;
    }
  }

  return corners;
}

function sampleEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  steps = 48
): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    out.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  }
  return out;
}

function buildFittedRectangle(corners: readonly Point[]): {
  points: Point[];
  isSquare: boolean;
} {
  // Determine dominant orientation from longest edge; snap near-horizontal/vertical to axis-aligned.
  let bestAngle = 0;
  let longest = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const len = dist(a, b);
    if (len > longest) {
      longest = len;
      bestAngle = Math.atan2(b.y - a.y, b.x - a.x);
    }
  }

  // Normalize angle to [-45deg, +45deg]
  let normalizedAngle = ((bestAngle * 180) / Math.PI) % 90;
  if (normalizedAngle > 45) normalizedAngle -= 90;
  if (normalizedAngle < -45) normalizedAngle += 90;

  const tiltRad = Math.abs(normalizedAngle) <= 12 ? 0 : (normalizedAngle * Math.PI) / 180;
  const cos = Math.cos(-tiltRad);
  const sin = Math.sin(-tiltRad);

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (const p of corners) {
    const u = p.x * cos - p.y * sin;
    const v = p.x * sin + p.y * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  let w = maxU - minU;
  let h = maxV - minV;
  const cu = (minU + maxU) / 2;
  const cv = (minV + maxV) / 2;

  const ratio = Math.min(w, h) / Math.max(1e-6, Math.max(w, h));
  const isSquare = ratio >= 0.8;
  if (isSquare) {
    const side = (w + h) / 2;
    w = side;
    h = side;
  }

  const hw = w / 2;
  const hh = h / 2;
  const rectUv: Point[] = [
    { x: cu - hw, y: cv - hh },
    { x: cu + hw, y: cv - hh },
    { x: cu + hw, y: cv + hh },
    { x: cu - hw, y: cv + hh },
    { x: cu - hw, y: cv - hh },
  ];

  const invCos = Math.cos(tiltRad);
  const invSin = Math.sin(tiltRad);
  const worldRect = rectUv.map((p) => ({
    x: p.x * invCos - p.y * invSin,
    y: p.x * invSin + p.y * invCos,
  }));

  return { points: worldRect, isSquare };
}

/**
 * Analyzes a completed freehand stroke in aspect-ratio-corrected space and snaps
 * recognizable geometric primitives (line, circle, ellipse, triangle, rectangle, square)
 * into clean vector geometry. Falls back to original points when ambiguous.
 */
export function recognizeGeometricShape(
  rawPoints: readonly Point[],
  aspectRatio = 16 / 9
): RecognizedShapeResult {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1 ? aspectRatio : 1;
  if (rawPoints.length < 2) {
    return { shapeKind: null, points: rawPoints.map((p) => ({ ...p })) };
  }

  const iso = rawPoints.map((p) => ({ x: p.x * safeAspect, y: p.y }));
  const toNormalized = (pts: readonly Point[]): Point[] =>
    pts.map((p) => ({ x: p.x / safeAspect, y: p.y }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < iso.length; i += 1) {
    const p = iso[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += dist(iso[i - 1], p);
    }
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);

  if (diag < 0.035 || pathLen < 0.035) {
    return { shapeKind: null, points: rawPoints.map((p) => ({ ...p })) };
  }

  const start = iso[0];
  const end = iso[iso.length - 1];
  const endGap = dist(start, end);

  // 1. Straight line check
  let maxLineDev = 0;
  for (const p of iso) {
    const d = pointToSegmentDistance(p, start, end);
    if (d > maxLineDev) maxLineDev = d;
  }

  const linearity = pathLen > 0 ? endGap / pathLen : 0;
  if (endGap >= 0.05 && linearity >= 0.88 && maxLineDev / endGap <= 0.085) {
    return {
      shapeKind: 'line',
      points: [{ ...rawPoints[0] }, { ...rawPoints[rawPoints.length - 1] }],
    };
  }

  // 2. Closed shape check
  const isClosed = endGap <= Math.max(0.08, diag * 0.42) && pathLen >= diag * 1.45;
  if (!isClosed) {
    if (endGap >= 0.06 && linearity >= 0.82 && maxLineDev / endGap <= 0.11) {
      return {
        shapeKind: 'line',
        points: [{ ...rawPoints[0] }, { ...rawPoints[rawPoints.length - 1] }],
      };
    }
    return { shapeKind: null, points: rawPoints.map((p) => ({ ...p })) };
  }

  const corners = simplifyClosedPolygon(iso, diag);

  // 3. Circle / Ellipse check (high radial regularity + >= 5 corners after simplification)
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = w / 2;
  const ry = h / 2;

  if (rx > 0.02 && ry > 0.02) {
    const normRadii = iso.map((p) => Math.hypot((p.x - cx) / rx, (p.y - cy) / ry));
    const meanNormR = normRadii.reduce((acc, v) => acc + v, 0) / normRadii.length;
    const variance =
      normRadii.reduce((acc, v) => acc + (v - meanNormR) ** 2, 0) / normRadii.length;
    const cvNorm = Math.sqrt(variance) / Math.max(1e-6, meanNormR);

    if (cvNorm <= 0.17 && corners.length >= 5) {
      const boxRatio = Math.min(w, h) / Math.max(w, h);
      if (boxRatio >= 0.78) {
        const radius = (rx + ry) / 2;
        return {
          shapeKind: 'circle',
          points: toNormalized(sampleEllipse(cx, cy, radius, radius)),
        };
      }
      return {
        shapeKind: 'ellipse',
        points: toNormalized(sampleEllipse(cx, cy, rx, ry)),
      };
    }
  }

  // 4. Triangle check
  if (corners.length === 3) {
    const closedTriangle = [corners[0], corners[1], corners[2], corners[0]];
    return {
      shapeKind: 'triangle',
      points: toNormalized(closedTriangle),
    };
  }

  // 5. Rectangle / Square check
  if (corners.length === 4) {
    const anglesValid = corners.every((c, idx) => {
      const prev = corners[(idx - 1 + 4) % 4];
      const next = corners[(idx + 1) % 4];
      const deg = (angleAtVertex(prev, c, next) * 180) / Math.PI;
      return deg >= 52 && deg <= 128;
    });

    if (anglesValid) {
      const fitted = buildFittedRectangle(corners);
      return {
        shapeKind: fitted.isSquare ? 'square' : 'rectangle',
        points: toNormalized(fitted.points),
      };
    }
  }

  return { shapeKind: null, points: rawPoints.map((p) => ({ ...p })) };
}

/**
 * Corner-preserving smoothing pass applied to completed freehand strokes so
 * handwritten letters keep crisp corners while curves lose micro-wobble.
 */
export function refineFreehandPoints(points: readonly Point[]): Point[] {
  if (points.length < 4) {
    return points.map((p) => ({ ...p }));
  }

  // Trim tiny pinch-release tail hooks (< 1.4% canvas diagonal) that reverse direction sharply
  let working = points.map((p) => ({ ...p }));
  if (working.length >= 5) {
    const a = working[working.length - 3];
    const b = working[working.length - 2];
    const c = working[working.length - 1];
    const lastLen = dist(b, c);
    const angleDeg = (angleAtVertex(a, b, c) * 180) / Math.PI;
    if (lastLen < 0.014 && angleDeg < 75) {
      working = working.slice(0, -1);
    }
  }

  const out: Point[] = [{ ...working[0] }];
  for (let i = 1; i < working.length - 1; i += 1) {
    const prev = working[i - 1];
    const curr = working[i];
    const next = working[i + 1];
    const angleDeg = (angleAtVertex(prev, curr, next) * 180) / Math.PI;
    // Preserve sharp handwriting corners (e.g. L, H, E)
    if (angleDeg < 110) {
      out.push({ ...curr });
    } else {
      out.push({
        x: prev.x * 0.2 + curr.x * 0.6 + next.x * 0.2,
        y: prev.y * 0.2 + curr.y * 0.6 + next.y * 0.2,
      });
    }
  }
  out.push({ ...working[working.length - 1] });
  return out;
}
