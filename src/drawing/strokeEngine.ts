import type {
  BrushSettings,
  DrawingMode,
  HandChannelId,
  HandCursorSnapshot,
  Point,
  Stroke,
  StudioSettings,
  TrackingSnapshot,
} from '../tracking/types';
import { recognizeGeometricShape, refineFreehandPoints } from './shapeRecognizer';

export interface StrokeEngineState {
  strokes: Stroke[];
  redoStack: Stroke[];
  activeStrokes: Record<HandChannelId, Stroke | null>;
}

const REFERENCE_DIMENSION = 720;
const MIN_POINT_DISTANCE_SQ = 0.0014 * 0.0014;

const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

let strokeCounter = 0;

function nextStrokeId(): string {
  strokeCounter += 1;
  return `stroke-${Date.now()}-${strokeCounter}`;
}

export function createInitialStrokeState(): StrokeEngineState {
  return {
    strokes: [],
    redoStack: [],
    activeStrokes: {
      hand1: null,
      hand2: null,
    },
  };
}

export function hasAnyActiveStroke(state: StrokeEngineState): boolean {
  return state.activeStrokes.hand1 !== null || state.activeStrokes.hand2 !== null;
}

export function getActiveStrokeCount(state: StrokeEngineState): number {
  return (
    (state.activeStrokes.hand1 ? 1 : 0) + (state.activeStrokes.hand2 ? 1 : 0)
  );
}

export function beginStroke(
  state: StrokeEngineState,
  point: Point,
  brush: BrushSettings,
  handId: HandChannelId = 'hand1'
): StrokeEngineState {
  const existing = state.activeStrokes[handId];
  const baseStrokes =
    existing && existing.points.length > 0 ? [...state.strokes, existing] : state.strokes;

  return {
    strokes: baseStrokes,
    redoStack: [],
    activeStrokes: {
      ...state.activeStrokes,
      [handId]: {
        id: nextStrokeId(),
        color: brush.color,
        size: brush.size,
        points: [{ x: point.x, y: point.y }],
        handId,
      },
    },
  };
}

export function appendStrokePoint(
  state: StrokeEngineState,
  point: Point,
  handId: HandChannelId = 'hand1'
): StrokeEngineState {
  const currentStroke = state.activeStrokes[handId];
  if (!currentStroke) {
    return state;
  }

  const { points } = currentStroke;
  const last = points[points.length - 1];
  if (last) {
    const dx = point.x - last.x;
    const dy = point.y - last.y;
    if (dx * dx + dy * dy < MIN_POINT_DISTANCE_SQ) {
      return state;
    }
  }

  return {
    ...state,
    activeStrokes: {
      ...state.activeStrokes,
      [handId]: {
        ...currentStroke,
        points: [...points, { x: point.x, y: point.y }],
      },
    },
  };
}

export interface EndStrokeOptions {
  mode?: DrawingMode;
  aspectRatio?: number;
}

export function endStroke(
  state: StrokeEngineState,
  handId: HandChannelId = 'hand1',
  options?: EndStrokeOptions
): StrokeEngineState {
  const currentStroke = state.activeStrokes[handId];
  if (!currentStroke) {
    return state;
  }

  let finalizedStroke: Stroke | null = currentStroke;
  if (options?.mode === 'shape') {
    if (currentStroke.points.length < 2) {
      finalizedStroke = null;
    } else {
      const recognized = recognizeGeometricShape(
        currentStroke.points,
        options.aspectRatio ?? 16 / 9,
        true
      );
      if (recognized.shapeKind && recognized.points.length >= 2) {
        finalizedStroke = {
          ...currentStroke,
          points: recognized.points,
          shapeKind: recognized.shapeKind,
        };
      } else {
        // In Shape mode, discard tiny accidental taps rather than leaving freehand marks.
        finalizedStroke = null;
      }
    }
  } else if (currentStroke.points.length >= 2) {
    finalizedStroke = {
      ...currentStroke,
      points: refineFreehandPoints(currentStroke.points),
    };
  }

  const committed =
    finalizedStroke && finalizedStroke.points.length > 0
      ? [...state.strokes, finalizedStroke]
      : state.strokes;

  return {
    strokes: committed,
    redoStack: state.redoStack,
    activeStrokes: {
      ...state.activeStrokes,
      [handId]: null,
    },
  };
}

export function endAllActiveStrokes(
  state: StrokeEngineState,
  options?: EndStrokeOptions
): StrokeEngineState {
  let next = endStroke(state, 'hand1', options);
  next = endStroke(next, 'hand2', options);
  return next;
}

export function undoLastStroke(state: StrokeEngineState): StrokeEngineState {
  // If a hand is actively drawing while user triggers undo, cancel the most recent active stroke first.
  if (state.activeStrokes.hand2) {
    return {
      ...state,
      activeStrokes: { ...state.activeStrokes, hand2: null },
    };
  }
  if (state.activeStrokes.hand1) {
    return {
      ...state,
      activeStrokes: { ...state.activeStrokes, hand1: null },
    };
  }
  if (state.strokes.length === 0) {
    return state;
  }
  const popped = state.strokes[state.strokes.length - 1];
  return {
    strokes: state.strokes.slice(0, -1),
    redoStack: [...state.redoStack, popped],
    activeStrokes: state.activeStrokes,
  };
}

export function redoLastStroke(state: StrokeEngineState): StrokeEngineState {
  if (state.redoStack.length === 0) {
    return state;
  }
  const restored = state.redoStack[state.redoStack.length - 1];
  return {
    strokes: [...state.strokes, restored],
    redoStack: state.redoStack.slice(0, -1),
    activeStrokes: state.activeStrokes,
  };
}

export function clearAllStrokes(): StrokeEngineState {
  return createInitialStrokeState();
}

export function scaleBrushSize(size: number, width: number, height: number): number {
  const minDim = Math.max(1, Math.min(width, height));
  return Math.max(1.5, size * (minDim / REFERENCE_DIMENSION));
}

export function drawSingleStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number
): void {
  const { points } = stroke;
  if (points.length === 0) {
    return;
  }

  const lineWidth = scaleBrushSize(stroke.size, width, height);
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    const p = points[0];
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (stroke.shapeKind === 'arrow' && points.length >= 5) {
    ctx.beginPath();
    ctx.moveTo(points[0].x * width, points[0].y * height);
    ctx.lineTo(points[1].x * width, points[1].y * height);
    ctx.moveTo(points[2].x * width, points[2].y * height);
    ctx.lineTo(points[3].x * width, points[3].y * height);
    ctx.lineTo(points[4].x * width, points[4].y * height);
    ctx.stroke();
    return;
  }

  ctx.beginPath();
  const p0 = points[0];
  ctx.moveTo(p0.x * width, p0.y * height);

  if (points.length === 2) {
    const p1 = points[1];
    ctx.lineTo(p1.x * width, p1.y * height);
    ctx.stroke();
    return;
  }

  const isSharpPolygon =
    stroke.shapeKind === 'triangle' ||
    stroke.shapeKind === 'rectangle' ||
    stroke.shapeKind === 'square' ||
    stroke.shapeKind === 'diamond' ||
    stroke.shapeKind === 'pentagon' ||
    stroke.shapeKind === 'hexagon' ||
    stroke.shapeKind === 'star';

  if (isSharpPolygon) {
    for (let i = 1; i < points.length - 1; i += 1) {
      const pt = points[i];
      ctx.lineTo(pt.x * width, pt.y * height);
    }
    ctx.closePath();
    ctx.stroke();
    return;
  }

  for (let i = 1; i < points.length - 1; i += 1) {
    const current = points[i];
    const next = points[i + 1];
    const midX = ((current.x + next.x) / 2) * width;
    const midY = ((current.y + next.y) / 2) * height;
    ctx.quadraticCurveTo(current.x * width, current.y * height, midX, midY);
  }

  const last = points[points.length - 1];
  ctx.lineTo(last.x * width, last.y * height);
  if (stroke.shapeKind === 'circle' || stroke.shapeKind === 'ellipse') {
    ctx.closePath();
  }
  ctx.stroke();
}

export function renderStrokesToCanvas(
  ctx: CanvasRenderingContext2D,
  strokes: readonly Stroke[],
  activeStrokes: Record<HandChannelId, Stroke | null> | Stroke | null,
  width: number,
  height: number
): void {
  ctx.clearRect(0, 0, width, height);

  for (const stroke of strokes) {
    drawSingleStroke(ctx, stroke, width, height);
  }

  if (activeStrokes) {
    if ('points' in activeStrokes) {
      drawSingleStroke(ctx, activeStrokes, width, height);
    } else {
      if (activeStrokes.hand1) {
        drawSingleStroke(ctx, activeStrokes.hand1, width, height);
      }
      if (activeStrokes.hand2) {
        drawSingleStroke(ctx, activeStrokes.hand2, width, height);
      }
    }
  }
}

function drawStudioGrid(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(219, 232, 216, 0.14)';
  ctx.lineWidth = 1;

  // Rule-of-thirds vertical and horizontal guides
  for (const fraction of [1 / 3, 2 / 3]) {
    const x = Math.round(width * fraction) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();

    const y = Math.round(height * fraction) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Subtle optical center crosshair
  const centerX = Math.round(width * 0.5) + 0.5;
  const centerY = Math.round(height * 0.5) + 0.5;
  ctx.strokeStyle = 'rgba(219, 232, 216, 0.24)';
  ctx.beginPath();
  ctx.moveTo(centerX - 10, centerY);
  ctx.lineTo(centerX + 10, centerY);
  ctx.moveTo(centerX, centerY - 10);
  ctx.lineTo(centerX, centerY + 10);
  ctx.stroke();

  // Subtle writing baseline guide at lower-middle with architectural end ticks
  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.34)';
  const baselineY = Math.round(height * 0.62) + 0.5;
  const leftX = Math.round(width * 0.08) + 0.5;
  const rightX = Math.round(width * 0.92) + 0.5;
  ctx.beginPath();
  ctx.moveTo(leftX, baselineY);
  ctx.lineTo(rightX, baselineY);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(leftX, baselineY - 5);
  ctx.lineTo(leftX, baselineY + 5);
  ctx.moveTo(rightX, baselineY - 5);
  ctx.lineTo(rightX, baselineY + 5);
  ctx.stroke();

  ctx.restore();
}

function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  skeleton: readonly Point[],
  isPinching: boolean,
  width: number,
  height: number
): void {
  if (skeleton.length < 21) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = isPinching ? 'rgba(45, 212, 191, 0.54)' : 'rgba(219, 232, 216, 0.24)';
  ctx.lineWidth = isPinching ? 1.75 : 1.35;

  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const a = skeleton[startIdx];
    const b = skeleton[endIdx];
    ctx.beginPath();
    ctx.moveTo(a.x * width, a.y * height);
    ctx.lineTo(b.x * width, b.y * height);
    ctx.stroke();
  }

  for (let i = 0; i < skeleton.length; i += 1) {
    if (i === 4 || i === 8) continue;
    const pt = skeleton[i];
    const px = pt.x * width;
    const py = pt.y * height;
    ctx.beginPath();
    ctx.arc(px, py, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = isPinching ? 'rgba(238, 244, 236, 0.78)' : 'rgba(219, 232, 216, 0.45)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(7, 43, 44, 0.55)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  ctx.restore();
}

function drawSingleHandCursor(
  ctx: CanvasRenderingContext2D,
  hand: HandCursorSnapshot,
  brush: BrushSettings,
  width: number,
  height: number,
  startThreshold: number,
  showDualBadge: boolean,
  showSkeleton: boolean
): void {
  if (!hand.handDetected || !hand.cursor) {
    return;
  }

  if (showSkeleton && hand.skeleton) {
    drawHandSkeleton(ctx, hand.skeleton, hand.isPinching, width, height);
  }

  const cx = hand.cursor.x * width;
  const cy = hand.cursor.y * height;
  const nibDiameter = scaleBrushSize(brush.size, width, height);
  const nibRadius = Math.max(4, nibDiameter / 2);

  if (!hand.isPinching && hand.thumbTip && hand.indexTip) {
    const tx = hand.thumbTip.x * width;
    const ty = hand.thumbTip.y * height;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([3, 4]);
    ctx.moveTo(tx, ty);
    ctx.lineTo(cx, cy);
    ctx.strokeStyle = 'rgba(219, 232, 216, 0.5)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(tx, ty, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#eef4ec';
    ctx.fill();
    ctx.strokeStyle = 'rgba(7, 43, 44, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();

  if (hand.isPinching) {
    ctx.beginPath();
    ctx.arc(cx, cy, nibRadius + 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(219, 232, 216, 0.2)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, nibRadius + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(7, 43, 44, 0.94)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, nibRadius, 0, Math.PI * 2);
    ctx.fillStyle = brush.color;
    ctx.fill();
    ctx.strokeStyle = '#eef4ec';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    const hoverRadius = Math.max(10, nibRadius + 5);

    if (hand.pinchRatio !== null) {
      const proximity = Math.max(
        0,
        Math.min(1, 1 - (hand.pinchRatio - startThreshold) / 0.65)
      );
      if (proximity > 0.04) {
        const arcRadius = hoverRadius + 6;
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          arcRadius,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * proximity
        );
        ctx.strokeStyle = `rgba(45, 212, 191, ${0.42 + 0.5 * proximity})`;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    ctx.beginPath();
    ctx.arc(cx, cy, hoverRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(7, 43, 44, 0.86)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, hoverRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#eef4ec';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Fine cardinal reticle ticks for razor-precise alignment
    ctx.strokeStyle = 'rgba(238, 244, 236, 0.82)';
    ctx.lineWidth = 1.2;
    const tickIn = hoverRadius - 2.5;
    const tickOut = hoverRadius + 2.5;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * tickIn, cy + dy * tickIn);
      ctx.lineTo(cx + dx * tickOut, cy + dy * tickOut);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3, nibRadius * 0.62), 0, Math.PI * 2);
    ctx.fillStyle = brush.color;
    ctx.globalAlpha = 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  if (showDualBadge) {
    const badgeLabel = hand.handId === 'hand1' ? '1' : '2';
    const bx = cx + nibRadius + 13;
    const by = cy - nibRadius - 11;
    ctx.beginPath();
    ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 43, 44, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(219, 232, 216, 0.82)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = '#eef4ec';
    ctx.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, bx, by + 0.5);
  }

  ctx.restore();
}

export interface ShapePreviewState {
  mode: DrawingMode;
  activeStrokes: Record<HandChannelId, Stroke | null>;
}

function drawShapeModeTrace(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number
): void {
  if (stroke.points.length < 2) return;

  // 1. Subtle dashed guide of the raw hand trace
  ctx.save();
  ctx.beginPath();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = 'rgba(219, 232, 216, 0.36)';
  ctx.lineWidth = 1.35;
  ctx.moveTo(stroke.points[0].x * width, stroke.points[0].y * height);
  for (let i = 1; i < stroke.points.length; i += 1) {
    ctx.lineTo(stroke.points[i].x * width, stroke.points[i].y * height);
  }
  ctx.stroke();
  ctx.restore();

  // 2. Live ghost preview of the converted perfect shape + geometric vertex nodes
  const aspectRatio = width > 0 && height > 0 ? width / height : 16 / 9;
  const recognized = recognizeGeometricShape(stroke.points, aspectRatio, true);
  if (recognized.shapeKind && recognized.points.length >= 2) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    drawSingleStroke(
      ctx,
      {
        ...stroke,
        points: recognized.points,
        shapeKind: recognized.shapeKind,
      },
      width,
      height
    );

    if (recognized.points.length <= 12) {
      ctx.globalAlpha = 0.95;
      for (const vertex of recognized.points) {
        const vx = vertex.x * width;
        const vy = vertex.y * height;
        ctx.beginPath();
        ctx.arc(vx, vy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#eef4ec';
        ctx.fill();
        ctx.strokeStyle = 'rgba(7, 43, 44, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function renderBrushCursorToCanvas(
  ctx: CanvasRenderingContext2D,
  tracking: TrackingSnapshot,
  brush: BrushSettings,
  width: number,
  height: number,
  startThreshold = 0.34,
  studio?: Pick<StudioSettings, 'showGrid' | 'showSkeleton'>,
  shapePreview?: ShapePreviewState
): void {
  ctx.clearRect(0, 0, width, height);

  if (studio?.showGrid) {
    drawStudioGrid(ctx, width, height);
  }

  if (shapePreview?.mode === 'shape') {
    if (shapePreview.activeStrokes.hand1) {
      drawShapeModeTrace(ctx, shapePreview.activeStrokes.hand1, width, height);
    }
    if (shapePreview.activeStrokes.hand2) {
      drawShapeModeTrace(ctx, shapePreview.activeStrokes.hand2, width, height);
    }
  }

  if (!tracking.handDetected) {
    return;
  }

  const showDualBadge = tracking.handsDetectedCount > 1;
  const showSkeleton = studio?.showSkeleton ?? false;

  drawSingleHandCursor(
    ctx,
    tracking.hands.hand1,
    brush,
    width,
    height,
    startThreshold,
    showDualBadge,
    showSkeleton
  );
  drawSingleHandCursor(
    ctx,
    tracking.hands.hand2,
    brush,
    width,
    height,
    startThreshold,
    showDualBadge,
    showSkeleton
  );
}

export function renderExportCanvas(
  strokes: readonly Stroke[],
  aspectWidth: number,
  aspectHeight: number
): HTMLCanvasElement {
  const safeW = Math.max(1, aspectWidth);
  const safeH = Math.max(1, aspectHeight);
  const scale = safeW < 1280 ? 1280 / safeW : 1;

  const exportWidth = Math.round(safeW * scale);
  const exportHeight = Math.round(safeH * scale);

  const canvas = document.createElement('canvas');
  canvas.width = exportWidth;
  canvas.height = exportHeight;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    renderStrokesToCanvas(ctx, strokes, null, exportWidth, exportHeight);
  }

  return canvas;
}

export function renderSharePreviewDataUrl(
  strokes: readonly Stroke[],
  aspectWidth: number,
  aspectHeight: number
): string {
  const safeW = Math.max(1, aspectWidth);
  const safeH = Math.max(1, aspectHeight);
  const targetWidth = 640;
  const targetHeight = Math.max(180, Math.round((safeH / safeW) * targetWidth));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#072b2c';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    renderStrokesToCanvas(ctx, strokes, null, targetWidth, targetHeight);
  }

  try {
    return canvas.toDataURL('image/webp', 0.86);
  } catch {
    return canvas.toDataURL('image/png');
  }
}

export async function renderExportPngBlob(
  strokes: readonly Stroke[],
  aspectWidth: number,
  aspectHeight: number
): Promise<{ blob: Blob | null; dataUrl: string }> {
  const canvas = renderExportCanvas(strokes, aspectWidth, aspectHeight);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png');
  });
  return {
    blob,
    dataUrl: blob ? '' : canvas.toDataURL('image/png'),
  };
}

function triggerDownload(href: string, filename: string, revokeAfterMs?: number): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (revokeAfterMs !== undefined) {
    setTimeout(() => URL.revokeObjectURL(href), revokeAfterMs);
  }
}

export async function exportArtworkPng(
  strokes: readonly Stroke[],
  aspectWidth: number,
  aspectHeight: number
): Promise<string> {
  const { blob, dataUrl } = await renderExportPngBlob(strokes, aspectWidth, aspectHeight);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `air-writing-${timestamp}.png`;

  const url = blob ? URL.createObjectURL(blob) : dataUrl;
  triggerDownload(url, filename, blob ? 1000 : undefined);
  return filename;
}

export async function copyArtworkPngToClipboard(
  strokes: readonly Stroke[],
  aspectWidth: number,
  aspectHeight: number
): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }

  const { blob } = await renderExportPngBlob(strokes, aspectWidth, aspectHeight);
  if (!blob) {
    return false;
  }

  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

export async function exportStudioSnapshotPng(
  video: HTMLVideoElement,
  strokes: readonly Stroke[],
  aspectWidth: number,
  aspectHeight: number,
  options: { mirrored: boolean; dimVideo: boolean }
): Promise<string> {
  const safeW = Math.max(1, aspectWidth);
  const safeH = Math.max(1, aspectHeight);
  const scale = safeW < 1280 ? 1280 / safeW : 1;

  const exportWidth = Math.round(safeW * scale);
  const exportHeight = Math.round(safeH * scale);

  const canvas = document.createElement('canvas');
  canvas.width = exportWidth;
  canvas.height = exportHeight;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#072b2c';
    ctx.fillRect(0, 0, exportWidth, exportHeight);

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const coverScale = Math.max(exportWidth / vw, exportHeight / vh);
      const drawW = vw * coverScale;
      const drawH = vh * coverScale;
      const dx = (exportWidth - drawW) / 2;
      const dy = (exportHeight - drawH) / 2;

      ctx.save();
      if (options.dimVideo) {
        ctx.filter = 'brightness(0.62) contrast(1.06)';
      }
      if (options.mirrored) {
        ctx.translate(exportWidth, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, dx, dy, drawW, drawH);
      ctx.restore();
    }

    for (const stroke of strokes) {
      drawSingleStroke(ctx, stroke, exportWidth, exportHeight);
    }
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `air-writing-snapshot-${timestamp}.png`;
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png');
  });
  const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
  triggerDownload(url, filename, blob ? 1000 : undefined);
  return filename;
}
