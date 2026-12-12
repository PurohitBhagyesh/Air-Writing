import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendStrokePoint,
  beginStroke,
  clearAllStrokes,
  copyArtworkPngToClipboard,
  createInitialStrokeState,
  drawSingleStroke,
  endAllActiveStrokes,
  endStroke,
  exportArtworkPng,
  exportStudioSnapshotPng,
  getActiveStrokeCount,
  hasAnyActiveStroke,
  redoLastStroke,
  renderBrushCursorToCanvas,
  renderStrokesToCanvas,
  undoLastStroke,
  type StrokeEngineState,
} from '../drawing/strokeEngine';
import { createCameraDisconnectedError, mapCameraError } from '../tracking/cameraErrors';
import { isPointInsideCanvas, mapVideoLandmarkToCanvas } from '../tracking/coordinates';
import { createMediaPipeHandTracker, type HandLandmarkDetector } from '../tracking/handTracker';
import { matchHandsToChannels } from '../tracking/multiHandMatcher';
import { HAND_LANDMARK, PinchDetector } from '../tracking/pinchDetector';
import { PointSmoother } from '../tracking/smoothing';
import type { RemoteCursorPayload } from '../collab/types';
import type {
  BrushSettings,
  CameraDeviceOption,
  CameraErrorInfo,
  CameraStatus,
  ContainerDimensions,
  DetectedHandInput,
  DrawingMode,
  HandChannelId,
  HandChannelMode,
  HandCursorSnapshot,
  NormalizedLandmark,
  Point,
  Stroke,
  StudioSettings,
  TrackingSnapshot,
  TrackingUiStatus,
} from '../tracking/types';

export type MockLandmarksInput =
  | readonly NormalizedLandmark[]
  | ReadonlyArray<readonly NormalizedLandmark[]>
  | null;

export interface AirWritingTestBridge {
  processLandmarks: (input: MockLandmarksInput, timestampMs?: number) => void;
  setMockLandmarksProvider: (provider: (() => MockLandmarksInput) | null) => void;
  getState: () => {
    cameraStatus: CameraStatus;
    mode: DrawingMode;
    strokeCount: number;
    hasActiveStroke: boolean;
    activeStrokeCount: number;
    canRedo: boolean;
    tracking: TrackingSnapshot;
    brush: BrushSettings;
    studio: StudioSettings;
    strokes: StrokeEngineState['strokes'];
  };
}

declare global {
  interface Window {
    __AIR_WRITING_TEST_BRIDGE__?: AirWritingTestBridge;
  }
}

function createEmptyHandSnapshot(handId: HandChannelId): HandCursorSnapshot {
  return {
    handId,
    handDetected: false,
    isPinching: false,
    pinchRatio: null,
    cursor: null,
    thumbTip: null,
    indexTip: null,
    skeleton: null,
  };
}

const EMPTY_TRACKING: TrackingSnapshot = {
  handDetected: false,
  isPinching: false,
  handsDetectedCount: 0,
  pinchRatio: null,
  cursor: null,
  thumbTip: null,
  indexTip: null,
  hands: {
    hand1: createEmptyHandSnapshot('hand1'),
    hand2: createEmptyHandSnapshot('hand2'),
  },
};

const EMPTY_UI_STATUS: TrackingUiStatus = {
  handDetected: false,
  isPinching: false,
  handsDetectedCount: 0,
  hand1Mode: 'idle',
  hand2Mode: 'idle',
};

const DEFAULT_STUDIO: StudioSettings = {
  mirrored: true,
  showGrid: false,
  showSkeleton: true,
  dimVideo: false,
};

function toHandMode(hand: HandCursorSnapshot): HandChannelMode {
  if (!hand.handDetected) return 'idle';
  return hand.isPinching ? 'drawing' : 'hovering';
}

function toUiStatus(snapshot: TrackingSnapshot): TrackingUiStatus {
  return {
    handDetected: snapshot.handDetected,
    isPinching: snapshot.isPinching,
    handsDetectedCount: snapshot.handsDetectedCount,
    hand1Mode: toHandMode(snapshot.hands.hand1),
    hand2Mode: toHandMode(snapshot.hands.hand2),
  };
}

function uiStatusEqual(a: TrackingUiStatus, b: TrackingUiStatus): boolean {
  return (
    a.handDetected === b.handDetected &&
    a.isPinching === b.isPinching &&
    a.handsDetectedCount === b.handsDetectedCount &&
    a.hand1Mode === b.hand1Mode &&
    a.hand2Mode === b.hand2Mode
  );
}

function normalizeDetectedInput(input: MockLandmarksInput): DetectedHandInput[] {
  if (!input || input.length === 0) {
    return [];
  }
  const first = input[0];
  if (Array.isArray(first)) {
    return (input as ReadonlyArray<readonly NormalizedLandmark[]>).map((landmarks) => ({
      landmarks,
    }));
  }
  return [{ landmarks: input as readonly NormalizedLandmark[] }];
}

export interface UseAirWritingControllerOptions {
  initialColor: string;
  initialSize: number;
  onCommittedStrokesChange?: (strokes: Stroke[]) => void;
  onLocalCursorFrame?: (payload: RemoteCursorPayload) => void;
}

export function useAirWritingController({
  initialColor,
  initialSize,
  onCommittedStrokesChange,
  onLocalCursorFrame,
}: UseAirWritingControllerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fullscreenHostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const artworkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [isFullscreenOptionsOpen, setIsFullscreenOptionsOpen] = useState(true);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<CameraErrorInfo | null>(null);
  const [cameras, setCameras] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [brush, setBrush] = useState<BrushSettings>({
    color: initialColor,
    size: initialSize,
  });
  const [mode, setMode] = useState<DrawingMode>('draw');
  const [studio, setStudio] = useState<StudioSettings>(DEFAULT_STUDIO);
  const [strokeCount, setStrokeCount] = useState(0);
  const [activeStrokeCount, setActiveStrokeCount] = useState(0);
  const [canRedo, setCanRedo] = useState(false);
  const [trackingUiStatus, setTrackingUiStatus] = useState<TrackingUiStatus>(EMPTY_UI_STATUS);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const brushRef = useRef<BrushSettings>(brush);
  const modeRef = useRef<DrawingMode>(mode);
  const studioRef = useRef<StudioSettings>(studio);
  const uiStatusRef = useRef<TrackingUiStatus>(EMPTY_UI_STATUS);
  const onCommittedStrokesChangeRef = useRef(onCommittedStrokesChange);
  const onLocalCursorFrameRef = useRef(onLocalCursorFrame);

  useEffect(() => {
    onCommittedStrokesChangeRef.current = onCommittedStrokesChange;
    onLocalCursorFrameRef.current = onLocalCursorFrame;
  }, [onCommittedStrokesChange, onLocalCursorFrame]);

  const extraStrokesRef = useRef<Stroke[]>([]);
  const extraCursorRef = useRef<RemoteCursorPayload | null>(null);

  const updateBrush = useCallback((next: BrushSettings) => {
    brushRef.current = next;
    setBrush(next);
  }, []);

  const updateMode = useCallback((next: DrawingMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const updateStudio = useCallback((next: StudioSettings) => {
    studioRef.current = next;
    setStudio(next);
  }, []);

  const strokeStateRef = useRef<StrokeEngineState>(createInitialStrokeState());
  const committedCacheRef = useRef<{
    canvas: HTMLCanvasElement | null;
    strokesRef: StrokeEngineState['strokes'] | null;
    width: number;
    height: number;
    dpr: number;
  }>({
    canvas: null,
    strokesRef: null,
    width: 0,
    height: 0,
    dpr: 1,
  });

  const containerSizeRef = useRef<ContainerDimensions>({ width: 1280, height: 720 });
  const dprRef = useRef<number>(1);

  const smoothersRef = useRef<Record<HandChannelId, PointSmoother>>({
    hand1: new PointSmoother({
      minCutoff: 1.05,
      beta: 16.0,
      dCutoff: 1.2,
      deadzone: 0.00075,
      outlierThreshold: 0.22,
    }),
    hand2: new PointSmoother({
      minCutoff: 1.05,
      beta: 16.0,
      dCutoff: 1.2,
      deadzone: 0.00075,
      outlierThreshold: 0.22,
    }),
  });

  const pinchDetectorsRef = useRef<Record<HandChannelId, PinchDetector>>({
    hand1: new PinchDetector({
      startThreshold: 0.34,
      endThreshold: 0.45,
      ratioSmoothing: 0.64,
      releaseSmoothing: 0.84,
    }),
    hand2: new PinchDetector({
      startThreshold: 0.34,
      endThreshold: 0.45,
      ratioSmoothing: 0.64,
      releaseSmoothing: 0.84,
    }),
  });

  const previousAnchorsRef = useRef<Record<HandChannelId, Point | null>>({
    hand1: null,
    hand2: null,
  });

  const trackingRef = useRef<TrackingSnapshot>(EMPTY_TRACKING);

  const streamRef = useRef<MediaStream | null>(null);
  const trackEndedCleanupRef = useRef<(() => void) | null>(null);
  const trackerRef = useRef<HandLandmarkDetector | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const isStoppingRef = useRef(false);
  const startRequestIdRef = useRef(0);
  const mockLandmarksProviderRef = useRef<(() => MockLandmarksInput) | null>(null);

  const syncUiStatus = useCallback((snapshot: TrackingSnapshot) => {
    const next = toUiStatus(snapshot);
    if (!uiStatusEqual(uiStatusRef.current, next)) {
      uiStatusRef.current = next;
      setTrackingUiStatus(next);
    }
  }, []);

  const syncStrokeCounts = useCallback(() => {
    setStrokeCount(strokeStateRef.current.strokes.length);
    setActiveStrokeCount(getActiveStrokeCount(strokeStateRef.current));
    setCanRedo(strokeStateRef.current.redoStack.length > 0);
  }, []);

  const redrawArtwork = useCallback(() => {
    const canvas = artworkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = containerSizeRef.current;
    const dpr = dprRef.current;
    const { strokes, activeStrokes } = strokeStateRef.current;
    const cache = committedCacheRef.current;

    if (!cache.canvas && typeof document !== 'undefined') {
      cache.canvas = document.createElement('canvas');
    }

    if (cache.canvas) {
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      const cacheInvalid =
        cache.strokesRef !== strokes ||
        cache.width !== width ||
        cache.height !== height ||
        cache.dpr !== dpr ||
        cache.canvas.width !== targetW ||
        cache.canvas.height !== targetH;

      if (cacheInvalid) {
        if (cache.canvas.width !== targetW || cache.canvas.height !== targetH) {
          cache.canvas.width = targetW;
          cache.canvas.height = targetH;
        }
        const cacheCtx = cache.canvas.getContext('2d');
        if (cacheCtx) {
          cacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderStrokesToCanvas(cacheCtx, strokes, null, width, height);
        }
        cache.strokesRef = strokes;
        cache.width = width;
        cache.height = height;
        cache.dpr = dpr;
      }

      ctx.clearRect(0, 0, width, height);
      if (typeof ctx.drawImage === 'function' && strokes.length > 0) {
        ctx.drawImage(cache.canvas, 0, 0, width, height);
      }
      for (const extra of extraStrokesRef.current) {
        drawSingleStroke(ctx, extra, width, height);
      }
      if (extraCursorRef.current?.activeStroke) {
        drawSingleStroke(ctx, extraCursorRef.current.activeStroke, width, height);
      }
      if (modeRef.current === 'draw') {
        if (activeStrokes.hand1) {
          drawSingleStroke(ctx, activeStrokes.hand1, width, height);
        }
        if (activeStrokes.hand2) {
          drawSingleStroke(ctx, activeStrokes.hand2, width, height);
        }
      }
      return;
    }

    renderStrokesToCanvas(
      ctx,
      [...strokes, ...extraStrokesRef.current],
      modeRef.current === 'draw' ? activeStrokes : null,
      width,
      height
    );
  }, []);

  const redrawCursor = useCallback((snapshot: TrackingSnapshot) => {
    const canvas = cursorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = containerSizeRef.current;
    renderBrushCursorToCanvas(
      ctx,
      snapshot,
      brushRef.current,
      width,
      height,
      pinchDetectorsRef.current.hand1.startThreshold,
      studioRef.current,
      {
        mode: modeRef.current,
        activeStrokes: strokeStateRef.current.activeStrokes,
      }
    );

    const remote = extraCursorRef.current;
    if (remote?.handDetected && remote.cursor) {
      const rx = remote.cursor.x * width;
      const ry = remote.cursor.y * height;
      ctx.save();
      ctx.beginPath();
      ctx.arc(rx, ry, remote.isPinching ? 8 : 11, 0, Math.PI * 2);
      ctx.fillStyle = remote.isPinching ? remote.color : 'rgba(238, 244, 236, 0.16)';
      ctx.fill();
      ctx.strokeStyle = remote.isPinching ? '#eef4ec' : remote.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#072b2c';
      ctx.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText('F', rx - 3, ry + 3);
      ctx.restore();
    }
  }, []);

  const syncCanvasResolution = useCallback(() => {
    const stage = stageRef.current;
    const artworkCanvas = artworkCanvasRef.current;
    const cursorCanvas = cursorCanvasRef.current;
    if (!stage || !artworkCanvas || !cursorCanvas) return;

    const rect = stage.getBoundingClientRect();
    const cssWidth = Math.max(1, Math.round(rect.width));
    const cssHeight = Math.max(1, Math.round(rect.height));
    const isCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const maxDpr = isCoarsePointer ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    containerSizeRef.current = { width: cssWidth, height: cssHeight };
    dprRef.current = dpr;

    for (const canvas of [artworkCanvas, cursorCanvas]) {
      const targetW = Math.round(cssWidth * dpr);
      const targetH = Math.round(cssHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    redrawArtwork();
    redrawCursor(trackingRef.current);
  }, [redrawArtwork, redrawCursor]);

  const commitEndedStroke = useCallback((channel?: HandChannelId) => {
    const { width, height } = containerSizeRef.current;
    const aspectRatio = width > 0 && height > 0 ? width / height : 16 / 9;
    const prevCount = strokeStateRef.current.strokes.length;
    const endOpts = { mode: modeRef.current, aspectRatio };

    strokeStateRef.current = channel
      ? endStroke(strokeStateRef.current, channel, endOpts)
      : endAllActiveStrokes(strokeStateRef.current, endOpts);

    if (modeRef.current === 'shape' && strokeStateRef.current.strokes.length > prevCount) {
      const latest = strokeStateRef.current.strokes[strokeStateRef.current.strokes.length - 1];
      if (latest?.shapeKind) {
        const label = latest.shapeKind.charAt(0).toUpperCase() + latest.shapeKind.slice(1);
        setExportNotice(`Snapped ${label}`);
      }
    }
  }, []);

  const handleTrackingDropped = useCallback(() => {
    if (hasAnyActiveStroke(strokeStateRef.current)) {
      commitEndedStroke();
      syncStrokeCounts();
      redrawArtwork();
      onCommittedStrokesChangeRef.current?.(strokeStateRef.current.strokes);
    }

    smoothersRef.current.hand1.reset();
    smoothersRef.current.hand2.reset();
    pinchDetectorsRef.current.hand1.reset();
    pinchDetectorsRef.current.hand2.reset();
    previousAnchorsRef.current = { hand1: null, hand2: null };

    if (trackingRef.current.handDetected || trackingRef.current.isPinching) {
      trackingRef.current = EMPTY_TRACKING;
      syncUiStatus(EMPTY_TRACKING);
    }
    onLocalCursorFrameRef.current?.({
      handDetected: false,
      isPinching: false,
      cursor: null,
      color: brushRef.current.color,
      size: brushRef.current.size,
      activeStroke: null,
    });
    redrawCursor(EMPTY_TRACKING);
  }, [commitEndedStroke, redrawArtwork, redrawCursor, syncStrokeCounts, syncUiStatus]);

  const processDetectedHands = useCallback(
    (detectedHands: readonly DetectedHandInput[], timestampMs = performance.now()) => {
      const video = videoRef.current;
      const videoDims =
        video && video.videoWidth > 0 && video.videoHeight > 0
          ? { width: video.videoWidth, height: video.videoHeight }
          : { width: 1280, height: 720 };

      const containerDims = containerSizeRef.current;
      const mirror = studioRef.current.mirrored;

      const validCandidates: Array<{
        index: number;
        landmarks: readonly NormalizedLandmark[];
        rawIndexTip: Point;
        rawThumbTip: Point;
      }> = [];

      detectedHands.slice(0, 2).forEach((hand, index) => {
        if (!hand.landmarks || hand.landmarks.length <= HAND_LANDMARK.PINKY_MCP) {
          return;
        }
        const rawIndexTip = mapVideoLandmarkToCanvas(
          hand.landmarks[HAND_LANDMARK.INDEX_TIP],
          videoDims,
          containerDims,
          { mirror, fit: 'cover' }
        );
        if (!isPointInsideCanvas(rawIndexTip, 0.04)) {
          return;
        }
        const rawThumbTip = mapVideoLandmarkToCanvas(
          hand.landmarks[HAND_LANDMARK.THUMB_TIP],
          videoDims,
          containerDims,
          { mirror, fit: 'cover' }
        );
        validCandidates.push({
          index,
          landmarks: hand.landmarks,
          rawIndexTip,
          rawThumbTip,
        });
      });

      if (validCandidates.length === 0) {
        handleTrackingDropped();
        return;
      }

      const assignments = matchHandsToChannels(
        validCandidates.map((c, idx) => ({ index: idx, anchor: c.rawIndexTip })),
        previousAnchorsRef.current
      );

      const channels: readonly HandChannelId[] = ['hand1', 'hand2'];
      const handSnapshots: Record<HandChannelId, HandCursorSnapshot> = {
        hand1: createEmptyHandSnapshot('hand1'),
        hand2: createEmptyHandSnapshot('hand2'),
      };

      let artworkDirty = false;
      let committedDirty = false;
      const nextAnchors: Record<HandChannelId, Point | null> = { hand1: null, hand2: null };

      for (const channel of channels) {
        const candidateIdx = assignments[channel];
        if (candidateIdx === null) {
          if (strokeStateRef.current.activeStrokes[channel]) {
            commitEndedStroke(channel);
            artworkDirty = true;
            committedDirty = true;
          }
          smoothersRef.current[channel].reset();
          pinchDetectorsRef.current[channel].reset();
          continue;
        }

        const candidate = validCandidates[candidateIdx];
        const smoothedCursor = smoothersRef.current[channel].smooth(
          candidate.rawIndexTip,
          timestampMs
        );
        const { isPinching, pinchRatio } = pinchDetectorsRef.current[channel].update(
          candidate.landmarks,
          videoDims
        );

        nextAnchors[channel] = candidate.rawIndexTip;

        const skeleton = studioRef.current.showSkeleton
          ? candidate.landmarks.map((lm) =>
              mapVideoLandmarkToCanvas(lm, videoDims, containerDims, {
                mirror,
                fit: 'cover',
              })
            )
          : null;

        handSnapshots[channel] = {
          handId: channel,
          handDetected: true,
          isPinching,
          pinchRatio,
          cursor: smoothedCursor,
          thumbTip: candidate.rawThumbTip,
          indexTip: smoothedCursor,
          skeleton,
        };

        if (isPinching) {
          if (!strokeStateRef.current.activeStrokes[channel]) {
            strokeStateRef.current = beginStroke(
              strokeStateRef.current,
              smoothedCursor,
              brushRef.current,
              channel
            );
          } else {
            strokeStateRef.current = appendStrokePoint(
              strokeStateRef.current,
              smoothedCursor,
              channel
            );
          }
          artworkDirty = true;
        } else if (strokeStateRef.current.activeStrokes[channel]) {
          commitEndedStroke(channel);
          artworkDirty = true;
          committedDirty = true;
        }
      }

      previousAnchorsRef.current = nextAnchors;

      const primaryHand = handSnapshots.hand1.handDetected
        ? handSnapshots.hand1
        : handSnapshots.hand2;
      const handsDetectedCount =
        (handSnapshots.hand1.handDetected ? 1 : 0) +
        (handSnapshots.hand2.handDetected ? 1 : 0);

      const snapshot: TrackingSnapshot = {
        handDetected: handsDetectedCount > 0,
        isPinching: handSnapshots.hand1.isPinching || handSnapshots.hand2.isPinching,
        handsDetectedCount,
        pinchRatio: primaryHand.pinchRatio,
        cursor: primaryHand.cursor,
        thumbTip: primaryHand.thumbTip,
        indexTip: primaryHand.indexTip,
        hands: handSnapshots,
      };

      trackingRef.current = snapshot;
      syncUiStatus(snapshot);

      if (committedDirty) {
        onCommittedStrokesChangeRef.current?.(strokeStateRef.current.strokes);
      }

      onLocalCursorFrameRef.current?.({
        handDetected: snapshot.handDetected,
        isPinching: snapshot.isPinching,
        cursor: snapshot.cursor,
        color: brushRef.current.color,
        size: brushRef.current.size,
        activeStroke:
          strokeStateRef.current.activeStrokes[primaryHand.handId] ?? null,
      });

      if (artworkDirty) {
        syncStrokeCounts();
        redrawArtwork();
      }

      redrawCursor(snapshot);
    },
    [commitEndedStroke, handleTrackingDropped, redrawArtwork, redrawCursor, syncStrokeCounts, syncUiStatus]
  );

  const processLandmarks = useCallback(
    (input: MockLandmarksInput, timestampMs = performance.now()) => {
      processDetectedHands(normalizeDetectedInput(input), timestampMs);
    },
    [processDetectedHands]
  );

  const releaseMediaStream = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    if (trackEndedCleanupRef.current) {
      trackEndedCleanupRef.current();
      trackEndedCleanupRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore individual track stop errors during teardown.
        }
      }
      streamRef.current = null;
    }
    setLocalVideoStream(null);

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    lastVideoTimeRef.current = -1;
  }, []);

  const stopCamera = useCallback(() => {
    isStoppingRef.current = true;
    startRequestIdRef.current += 1;
    handleTrackingDropped();
    releaseMediaStream();
    setCameraError(null);
    setCameraStatus('idle');
    isStoppingRef.current = false;
  }, [handleTrackingDropped, releaseMediaStream]);

  const handleUnexpectedDisconnect = useCallback(() => {
    if (isStoppingRef.current) return;
    handleTrackingDropped();
    releaseMediaStream();
    setCameraError(createCameraDisconnectedError());
    setCameraStatus('error');
  }, [handleTrackingDropped, releaseMediaStream]);

  const refreshCameraList = useCallback(async (activeStream: MediaStream) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput' && d.deviceId)
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setCameras(videoInputs);

      const activeTrack = activeStream.getVideoTracks()[0];
      const activeId = activeTrack?.getSettings?.().deviceId;
      if (activeId) {
        setSelectedDeviceId(activeId);
      } else if (videoInputs.length > 0) {
        setSelectedDeviceId((prev) => prev || videoInputs[0].deviceId);
      }
    } catch {
      // Device enumeration is optional enhancement; ignore failures.
    }
  }, []);

  const startDetectionLoop = useCallback(() => {
    const tick = () => {
      if (isStoppingRef.current || !streamRef.current) {
        return;
      }

      const video = videoRef.current;
      const tracker = trackerRef.current;
      const mockProvider = mockLandmarksProviderRef.current;

      if (mockProvider) {
        try {
          const input = mockProvider();
          processLandmarks(input, performance.now());
        } catch {
          handleTrackingDropped();
        }
      } else if (
        video &&
        tracker &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.currentTime !== lastVideoTimeRef.current
      ) {
        lastVideoTimeRef.current = video.currentTime;
        try {
          const hands = tracker.detectForVideo(video, performance.now());
          processDetectedHands(hands, performance.now());
        } catch {
          handleTrackingDropped();
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
    }
    rafIdRef.current = requestAnimationFrame(tick);
  }, [handleTrackingDropped, processDetectedHands, processLandmarks]);

  const startCameraWithDevice = useCallback(
    async (deviceId?: string, nextFacingMode: 'user' | 'environment' = facingMode) => {
      const requestId = startRequestIdRef.current + 1;
      startRequestIdRef.current = requestId;

      setCameraError(null);
      setCameraStatus('starting');

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setCameraError(
          mapCameraError(new DOMException('MediaDevices unavailable', 'UnsupportedError'))
        );
        setCameraStatus('error');
        return;
      }

      // Release any prior stream cleanly when switching cameras.
      releaseMediaStream();

      let acquiredStream: MediaStream | null = null;
      try {
        const videoConstraint: MediaTrackConstraints = deviceId
          ? {
              deviceId: { exact: deviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 60 },
            }
          : {
              facingMode: nextFacingMode,
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 60 },
            };

        acquiredStream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: false,
        });

        if (startRequestIdRef.current !== requestId) {
          for (const track of acquiredStream.getTracks()) {
            track.stop();
          }
          return;
        }

        streamRef.current = acquiredStream;
        setLocalVideoStream(acquiredStream);

        const videoTracks = acquiredStream.getVideoTracks();
        const onEnded = () => {
          handleUnexpectedDisconnect();
        };
        for (const track of videoTracks) {
          track.addEventListener('ended', onEnded);
        }
        trackEndedCleanupRef.current = () => {
          for (const track of videoTracks) {
            track.removeEventListener('ended', onEnded);
          }
        };

        const video = videoRef.current;
        if (video) {
          video.srcObject = acquiredStream;
          await video.play();
        }

        if (!trackerRef.current && !mockLandmarksProviderRef.current) {
          trackerRef.current = await createMediaPipeHandTracker();
        }

        if (startRequestIdRef.current !== requestId) {
          releaseMediaStream();
          return;
        }

        await refreshCameraList(acquiredStream);

        setCameraStatus('active');
        startDetectionLoop();
      } catch (error) {
        if (acquiredStream) {
          for (const track of acquiredStream.getTracks()) {
            track.stop();
          }
        }
        releaseMediaStream();
        if (startRequestIdRef.current === requestId) {
          setCameraError(mapCameraError(error));
          setCameraStatus('error');
        }
      }
    },
    [facingMode, handleUnexpectedDisconnect, refreshCameraList, releaseMediaStream, startDetectionLoop]
  );

  const startCamera = useCallback(async () => {
    if (cameraStatus === 'starting' || cameraStatus === 'active') {
      return;
    }
    await startCameraWithDevice(selectedDeviceId || undefined, facingMode);
  }, [cameraStatus, facingMode, selectedDeviceId, startCameraWithDevice]);

  const switchCamera = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      handleTrackingDropped();
      await startCameraWithDevice(deviceId);
    },
    [handleTrackingDropped, startCameraWithDevice]
  );

  const flipCameraFacing = useCallback(async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    setSelectedDeviceId('');
    updateStudio({ ...studioRef.current, mirrored: nextFacing === 'user' });
    handleTrackingDropped();
    if (cameraStatus === 'active') {
      await startCameraWithDevice(undefined, nextFacing);
    }
  }, [cameraStatus, facingMode, handleTrackingDropped, startCameraWithDevice, updateStudio]);

  const undo = useCallback(() => {
    strokeStateRef.current = undoLastStroke(strokeStateRef.current);
    syncStrokeCounts();
    redrawArtwork();
    onCommittedStrokesChangeRef.current?.(strokeStateRef.current.strokes);
  }, [redrawArtwork, syncStrokeCounts]);

  const redo = useCallback(() => {
    strokeStateRef.current = redoLastStroke(strokeStateRef.current);
    syncStrokeCounts();
    redrawArtwork();
    onCommittedStrokesChangeRef.current?.(strokeStateRef.current.strokes);
  }, [redrawArtwork, syncStrokeCounts]);

  const clearCanvas = useCallback(() => {
    strokeStateRef.current = clearAllStrokes();
    syncStrokeCounts();
    redrawArtwork();
    onCommittedStrokesChangeRef.current?.(strokeStateRef.current.strokes);
  }, [redrawArtwork, syncStrokeCounts]);

  const setRemoteOverlay = useCallback(
    (strokes: Stroke[], cursor: RemoteCursorPayload | null) => {
      extraStrokesRef.current = strokes;
      extraCursorRef.current = cursor;
      redrawArtwork();
      redrawCursor(trackingRef.current);
    },
    [redrawArtwork, redrawCursor]
  );

  const getLocalStrokes = useCallback(() => strokeStateRef.current.strokes, []);
  const getCanvasSize = useCallback(() => containerSizeRef.current, []);

  const getCommittedStrokesForExport = useCallback(() => {
    const extras = extraStrokesRef.current;
    if (modeRef.current === 'shape') {
      return [...strokeStateRef.current.strokes, ...extras];
    }
    const extraActive = [
      strokeStateRef.current.activeStrokes.hand1,
      strokeStateRef.current.activeStrokes.hand2,
    ].filter((s): s is NonNullable<typeof s> => s !== null && s.points.length > 0);
    return [...strokeStateRef.current.strokes, ...extras, ...extraActive];
  }, []);

  const downloadPng = useCallback(async () => {
    const committed = getCommittedStrokesForExport();
    const { width, height } = containerSizeRef.current;
    const filename = await exportArtworkPng(committed, width, height);
    setExportNotice(`Saved ${filename}`);
  }, [getCommittedStrokesForExport]);

  const copyPng = useCallback(async () => {
    const committed = getCommittedStrokesForExport();
    const { width, height } = containerSizeRef.current;
    try {
      const copied = await copyArtworkPngToClipboard(committed, width, height);
      setExportNotice(copied ? 'Copied transparent PNG' : 'Clipboard unavailable');
    } catch {
      setExportNotice('Clipboard write blocked');
    }
  }, [getCommittedStrokesForExport]);

  const saveSnapshot = useCallback(async () => {
    const video = videoRef.current;
    if (!video || cameraStatus !== 'active') return;
    const committed = getCommittedStrokesForExport();
    const { width, height } = containerSizeRef.current;
    const filename = await exportStudioSnapshotPng(video, committed, width, height, {
      mirrored: studioRef.current.mirrored,
      dimVideo: studioRef.current.dimVideo,
    });
    setExportNotice(`Saved ${filename}`);
  }, [cameraStatus, getCommittedStrokesForExport]);

  useEffect(() => {
    if (!exportNotice) return;
    const timer = window.setTimeout(() => setExportNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [exportNotice]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    syncCanvasResolution();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        syncCanvasResolution();
      });
      observer.observe(stage);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', syncCanvasResolution);
    return () => window.removeEventListener('resize', syncCanvasResolution);
  }, [syncCanvasResolution]);

  useEffect(() => {
    redrawCursor(trackingRef.current);
  }, [brush, studio, redrawCursor]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleTrackingDropped();
      }
    };

    const handlePageHide = () => {
      handleTrackingDropped();
      releaseMediaStream();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      handleTrackingDropped();
      releaseMediaStream();
      if (trackerRef.current) {
        trackerRef.current.close();
        trackerRef.current = null;
      }
    };
  }, [handleTrackingDropped, releaseMediaStream]);

  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;

  const exitFullscreen = useCallback(async () => {
    setIsPseudoFullscreen(false);
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore if document already exited fullscreen.
      }
    }
    setIsNativeFullscreen(false);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreen();
      return;
    }

    setIsFullscreenOptionsOpen(true);
    const host = fullscreenHostRef.current;
    if (host && typeof host.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
      try {
        await host.requestFullscreen();
        setIsNativeFullscreen(true);
        return;
      } catch {
        // Fall back to full-viewport CSS studio mode when native Fullscreen API is blocked (e.g. iOS Safari).
      }
    }
    setIsPseudoFullscreen(true);
  }, [exitFullscreen, isFullscreen]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = document.fullscreenElement === fullscreenHostRef.current;
      setIsNativeFullscreen(active);
      requestAnimationFrame(() => {
        syncCanvasResolution();
      });
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [syncCanvasResolution]);

  useEffect(() => {
    requestAnimationFrame(() => {
      syncCanvasResolution();
    });
  }, [isFullscreen, syncCanvasResolution]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isPseudoFullscreen) {
        event.preventDefault();
        setIsPseudoFullscreen(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey) {
        const key = event.key.toLowerCase();
        if (key === 'z' && !event.shiftKey) {
          event.preventDefault();
          undo();
        } else if ((key === 'z' && event.shiftKey) || key === 'y') {
          event.preventDefault();
          redo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPseudoFullscreen, redo, undo]);

  useEffect(() => {
    window.__AIR_WRITING_TEST_BRIDGE__ = {
      processLandmarks,
      setMockLandmarksProvider: (provider) => {
        mockLandmarksProviderRef.current = provider;
      },
      getState: () => ({
        cameraStatus,
        mode: modeRef.current,
        strokeCount: strokeStateRef.current.strokes.length,
        hasActiveStroke: hasAnyActiveStroke(strokeStateRef.current),
        activeStrokeCount: getActiveStrokeCount(strokeStateRef.current),
        canRedo: strokeStateRef.current.redoStack.length > 0,
        tracking: trackingRef.current,
        brush: brushRef.current,
        studio: studioRef.current,
        strokes: strokeStateRef.current.strokes,
      }),
    };
    return () => {
      delete window.__AIR_WRITING_TEST_BRIDGE__;
    };
  }, [cameraStatus, processLandmarks]);

  return {
    videoRef,
    fullscreenHostRef,
    stageRef,
    artworkCanvasRef,
    cursorCanvasRef,
    isFullscreen,
    isPseudoFullscreen,
    isFullscreenOptionsOpen,
    setIsFullscreenOptionsOpen,
    toggleFullscreen,
    exitFullscreen,
    cameraStatus,
    localVideoStream,
    cameraError,
    cameras,
    selectedDeviceId,
    brush,
    setBrush: updateBrush,
    mode,
    setMode: updateMode,
    studio,
    setStudio: updateStudio,
    strokeCount,
    activeStrokeCount,
    canRedo,
    hasArtwork: strokeCount > 0 || activeStrokeCount > 0,
    trackingUiStatus,
    exportNotice,
    startCamera,
    stopCamera,
    switchCamera,
    flipCameraFacing,
    facingMode,
    undo,
    redo,
    clearCanvas,
    downloadPng,
    copyPng,
    saveSnapshot,
    setRemoteOverlay,
    getLocalStrokes,
    getCanvasSize,
    syncCanvasResolution,
  };
}
