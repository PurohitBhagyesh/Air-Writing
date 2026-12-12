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

function averagePolygonEdgeDistance(iso: readonly Point[], corners: readonly Point[]): number {
  if (iso.length === 0 || corners.length < 3) return Infinity;
  let total = 0;
  for (const p of iso) {
    let minEdge = Infinity;
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      const d = pointToSegmentDistance(p, a, b);
      if (d < minEdge) minEdge = d;
    }
    total += minEdge;
  }
  return total / iso.length;
}

function averageEllipseDistance(
  iso: readonly Point[],
  cx: number,
  cy: number,
  rx: number,
  ry: number
): number {
  if (iso.length === 0 || rx <= 1e-6 || ry <= 1e-6) return Infinity;
  let total = 0;
  const avgR = (rx + ry) / 2;
  for (const p of iso) {
    const normR = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    total += Math.abs(normR - 1) * avgR;
  }
  return total / iso.length;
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
  const simplified = rdpSimplify(points, diag * 0.065);
  const deduped: Point[] = [];
  for (const pt of simplified) {
    const prev = deduped[deduped.length - 1];
    if (!prev || dist(prev, pt) > diag * 0.08) {
      deduped.push(pt);
    }
  }
  if (deduped.length > 2 && dist(deduped[0], deduped[deduped.length - 1]) <= diag * 0.14) {
    deduped.pop();
  }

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
      if (angleDeg > 154) {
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

function sampleRegularPolygon(cx: number, cy: number, rx: number, ry: number, sides: number): Point[] {
  const out: Point[] = [];
  const startAngle = -Math.PI / 2;
  for (let i = 0; i <= sides; i += 1) {
    const angle = startAngle + ((i % sides) / sides) * Math.PI * 2;
    out.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  }
  return out;
}

function sampleStar(cx: number, cy: number, outerRadius: number): Point[] {
  const out: Point[] = [];
  const innerRadius = outerRadius * 0.42;
  const totalVertices = 10;
  const startAngle = -Math.PI / 2;
  for (let i = 0; i <= totalVertices; i += 1) {
    const idx = i % totalVertices;
    const r = idx % 2 === 0 ? outerRadius : innerRadius;
    const angle = startAngle + (idx / totalVertices) * Math.PI * 2;
    out.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }
  return out;
}

function tryBuildArrow(iso: readonly Point[]): Point[] | null {
  if (iso.length < 5) return null;
  const start = iso[0];
  // Find the point farthest from start; if it's in the final 45% of the stroke and the end hooks back cleanly, treat as an arrow.
  let tipIdx = 0;
  let maxDistFromStart = 0;
  for (let i = 1; i < iso.length; i += 1) {
    const d = dist(start, iso[i]);
    if (d > maxDistFromStart) {
      maxDistFromStart = d;
      tipIdx = i;
    }
  }

  if (tipIdx < 2 || tipIdx >= iso.length - 1) return null;
  if (tipIdx / (iso.length - 1) < 0.45) return null;

  const tip = iso[tipIdx];
  const shaftLen = dist(start, tip);
  if (shaftLen < 0.06) return null;

  // Verify the shaft (start -> tip) is fairly straight
  let maxShaftDev = 0;
  for (let i = 0; i <= tipIdx; i += 1) {
    const d = pointToSegmentDistance(iso[i], start, tip);
    if (d > maxShaftDev) maxShaftDev = d;
  }
  if (maxShaftDev / shaftLen > 0.14) return null;

  const end = iso[iso.length - 1];
  const hookLen = dist(tip, end);
  if (hookLen < shaftLen * 0.1 || hookLen > shaftLen * 0.55) return null;

  const turnAngleDeg = (angleAtVertex(start, tip, end) * 180) / Math.PI;
  if (turnAngleDeg > 85) return null;

  const dirAngle = Math.atan2(tip.y - start.y, tip.x - start.x);
  const headLen = Math.min(shaftLen * 0.28, Math.max(shaftLen * 0.18, hookLen * 0.85));
  const wingSpread = Math.PI / 6; // 30 degrees

  const leftWing = {
    x: tip.x - Math.cos(dirAngle - wingSpread) * headLen,
    y: tip.y - Math.sin(dirAngle - wingSpread) * headLen,
  };
  const rightWing = {
    x: tip.x - Math.cos(dirAngle + wingSpread) * headLen,
    y: tip.y - Math.sin(dirAngle + wingSpread) * headLen,
  };

  return [start, tip, leftWing, tip, rightWing];
}

function isStarLike(iso: readonly Point[], corners: readonly Point[], cx: number, cy: number): boolean {
  if (corners.length < 8 || corners.length > 14) {
    return false;
  }
  const radii = corners.map((c) => Math.hypot(c.x - cx, c.y - cy));
  const minR = Math.min(...radii);
  const maxR = Math.max(...radii);
  if (maxR < 1e-6 || minR / maxR > 0.68) {
    return false;
  }

  let alternations = 0;
  const mid = (minR + maxR) / 2;
  for (let i = 0; i < radii.length; i += 1) {
    const currHigh = radii[i] >= mid;
    const nextHigh = radii[(i + 1) % radii.length] >= mid;
    if (currHigh !== nextHigh) {
      alternations += 1;
    }
  }
  void iso;
  return alternations >= 6;
}

function buildFittedQuad(corners: readonly Point[], cx: number, cy: number, w: number, h: number): {
  points: Point[];
  kind: 'square' | 'rectangle' | 'diamond';
} {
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

  let normalizedAngle = ((bestAngle * 180) / Math.PI) % 90;
  if (normalizedAngle > 45) normalizedAngle -= 90;
  if (normalizedAngle < -45) normalizedAngle += 90;

  // Diagonal ~45 deg orientation -> symmetric Diamond
  if (Math.abs(normalizedAngle) >= 28) {
    const rx = w / 2;
    const ry = h / 2;
    return {
      kind: 'diamond',
      points: [
        { x: cx, y: cy - ry },
        { x: cx + rx, y: cy },
        { x: cx, y: cy + ry },
        { x: cx - rx, y: cy },
        { x: cx, y: cy - ry },
      ],
    };
  }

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

  let rectW = maxU - minU;
  let rectH = maxV - minV;
  const cu = (minU + maxU) / 2;
  const cv = (minV + maxV) / 2;

  const ratio = Math.min(rectW, rectH) / Math.max(1e-6, Math.max(rectW, rectH));
  const isSquare = ratio >= 0.8;
  if (isSquare) {
    const side = (rectW + rectH) / 2;
    rectW = side;
    rectH = side;
  }

  const hw = rectW / 2;
  const hh = rectH / 2;
  const rectUv: Point[] = [
    { x: cu - hw, y: cv - hh },
    { x: cu + hw, y: cv - hh },
    { x: cu + hw, y: cv + hh },
    { x: cu - hw, y: cv + hh },
    { x: cu - hw, y: cv - hh },
  ];

  const invCos = Math.cos(tiltRad);
  const invSin = Math.sin(tiltRad);
  return {
    kind: isSquare ? 'square' : 'rectangle',
    points: rectUv.map((p) => ({
      x: p.x * invCos - p.y * invSin,
      y: p.x * invSin + p.y * invCos,
    })),
  };
}

/**
 * Analyzes a completed stroke in aspect-ratio-corrected space and snaps it into
 * a clean geometric shape (line, arrow, circle, ellipse, triangle, square,
 * rectangle, diamond, pentagon, hexagon, or star).
 * When `forceConvert` is true (Shape mode), any non-trivial gesture converts to
 * the closest perfect shape so rough freehand scribbles are never kept.
 */
export function recognizeGeometricShape(
  rawPoints: readonly Point[],
  aspectRatio = 16 / 9,
  forceConvert = true
): RecognizedShapeResult {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1 ? aspectRatio : 1;
  if (rawPoints.length < 2) {
    return { shapeKind: null, points: [] };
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

  if (diag < 0.035 && pathLen < 0.035) {
    return { shapeKind: null, points: [] };
  }

  const start = iso[0];
  const end = iso[iso.length - 1];
  const endGap = dist(start, end);

  // 1. Arrow check (open stroke with straight shaft and return arrowhead hook)
  const arrowIso = tryBuildArrow(iso);
  if (arrowIso) {
    return {
      shapeKind: 'arrow',
      points: toNormalized(arrowIso),
    };
  }

  // 2. Straight line check
  let maxLineDev = 0;
  for (const p of iso) {
    const d = pointToSegmentDistance(p, start, end);
    if (d > maxLineDev) maxLineDev = d;
  }

  const linearity = pathLen > 0 ? endGap / pathLen : 0;
  if (endGap >= 0.045 && linearity >= 0.85 && maxLineDev / endGap <= 0.1) {
    return {
      shapeKind: 'line',
      points: [{ ...rawPoints[0] }, { ...rawPoints[rawPoints.length - 1] }],
    };
  }

  const isClosed = endGap <= Math.max(0.08, diag * 0.48) && pathLen >= diag * 1.4;
  if (!isClosed) {
    if (forceConvert) {
      return {
        shapeKind: 'line',
        points: [{ ...rawPoints[0] }, { ...rawPoints[rawPoints.length - 1] }],
      };
    }
    return { shapeKind: null, points: rawPoints.map((p) => ({ ...p })) };
  }

  const corners = simplifyClosedPolygon(iso, diag);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = w / 2;
  const ry = h / 2;
  const boxRatio = Math.min(w, h) / Math.max(1e-6, Math.max(w, h));

  // 3. Star check (alternating peaks and valleys)
  if (isStarLike(iso, corners, cx, cy)) {
    return {
      shapeKind: 'star',
      points: toNormalized(sampleStar(cx, cy, (rx + ry) / 2)),
    };
  }

  // 4. Triangle check
  if (corners.length === 3) {
    return {
      shapeKind: 'triangle',
      points: toNormalized([corners[0], corners[1], corners[2], corners[0]]),
    };
  }

  // 5. Quad check (Diamond / Square / Rectangle)
  if (corners.length === 4) {
    const anglesValid = corners.every((c, idx) => {
      const prev = corners[(idx - 1 + 4) % 4];
      const next = corners[(idx + 1) % 4];
      const deg = (angleAtVertex(prev, c, next) * 180) / Math.PI;
      return deg >= 45 && deg <= 135;
    });

    if (anglesValid || forceConvert) {
      const fitted = buildFittedQuad(corners, cx, cy, w, h);
      return {
        shapeKind: fitted.kind,
        points: toNormalized(fitted.points),
      };
    }
  }

  const ellipseFitErr = averageEllipseDistance(iso, cx, cy, rx, ry);

  // 6. Pentagon check (5 distinct corners whose edges fit tighter than a circle/ellipse)
  if (corners.length === 5) {
    const polyFitErr = averagePolygonEdgeDistance(iso, corners);
    if (polyFitErr <= ellipseFitErr * 1.1) {
      return {
        shapeKind: 'pentagon',
        points: toNormalized(sampleRegularPolygon(cx, cy, rx, ry, 5)),
      };
    }
  }

  // 7. Hexagon check (6 distinct corners whose edges fit tighter than a circle/ellipse)
  if (corners.length === 6) {
    const polyFitErr = averagePolygonEdgeDistance(iso, corners);
    if (polyFitErr <= ellipseFitErr * 1.1) {
      return {
        shapeKind: 'hexagon',
        points: toNormalized(sampleRegularPolygon(cx, cy, rx, ry, 6)),
      };
    }
  }

  // 8. Circle / Ellipse check
  if (rx > 0.02 && ry > 0.02) {
    const normRadii = iso.map((p) => Math.hypot((p.x - cx) / rx, (p.y - cy) / ry));
    const meanNormR = normRadii.reduce((acc, v) => acc + v, 0) / normRadii.length;
    const variance =
      normRadii.reduce((acc, v) => acc + (v - meanNormR) ** 2, 0) / normRadii.length;
    const cvNorm = Math.sqrt(variance) / Math.max(1e-6, meanNormR);

    if (cvNorm <= 0.17 && corners.length >= 5) {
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

  // Strict Shape mode fallback: always convert closed ambiguous paths into Circle or Ellipse.
  if (forceConvert) {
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
