import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendStrokePoint,
  beginStroke,
  clearAllStrokes,
  createInitialStrokeState,
  endAllActiveStrokes,
  endStroke,
  exportArtworkPng,
  getActiveStrokeCount,
  hasAnyActiveStroke,
  redoLastStroke,
  renderBrushCursorToCanvas,
  renderStrokesToCanvas,
  undoLastStroke,
  type StrokeEngineState,
} from '../drawing/strokeEngine';
import { mapCameraError } from '../tracking/cameraErrors';
import { isPointInsideCanvas, mapVideoLandmarkToCanvas } from '../tracking/coordinates';
import { createMediaPipeHandTracker, type HandLandmarkDetector } from '../tracking/handTracker';
import { matchHandsToChannels } from '../tracking/multiHandMatcher';
import { HAND_LANDMARK, PinchDetector } from '../tracking/pinchDetector';
import { PointSmoother } from '../tracking/smoothing';
import type {
  BrushSettings,
  CameraErrorInfo,
  CameraStatus,
  ContainerDimensions,
  DetectedHandInput,
  HandChannelId,
  HandCursorSnapshot,
  NormalizedLandmark,
  Point,
  StudioSettings,
  TrackingSnapshot,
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

const DEFAULT_STUDIO: StudioSettings = {
  mirrored: true,
  showGrid: false,
  showSkeleton: true,
  dimVideo: false,
};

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
}

export function useAirWritingController({
  initialColor,
  initialSize,
}: UseAirWritingControllerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const artworkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<CameraErrorInfo | null>(null);
  const [brush, setBrush] = useState<BrushSettings>({
    color: initialColor,
    size: initialSize,
  });
  const [studio, setStudio] = useState<StudioSettings>(DEFAULT_STUDIO);
  const [strokeCount, setStrokeCount] = useState(0);
  const [activeStrokeCount, setActiveStrokeCount] = useState(0);
  const [canRedo, setCanRedo] = useState(false);
  const [tracking, setTracking] = useState<TrackingSnapshot>(EMPTY_TRACKING);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const brushRef = useRef<BrushSettings>(brush);
  const studioRef = useRef<StudioSettings>(studio);

  const updateBrush = useCallback((next: BrushSettings) => {
    brushRef.current = next;
    setBrush(next);
  }, []);

  const updateStudio = useCallback((next: StudioSettings) => {
    studioRef.current = next;
    setStudio(next);
  }, []);

  const strokeStateRef = useRef<StrokeEngineState>(createInitialStrokeState());
  const containerSizeRef = useRef<ContainerDimensions>({ width: 1280, height: 720 });

  const smoothersRef = useRef<Record<HandChannelId, PointSmoother>>({
    hand1: new PointSmoother({ minCutoff: 1.5, beta: 0.09, dCutoff: 1.0 }),
    hand2: new PointSmoother({ minCutoff: 1.5, beta: 0.09, dCutoff: 1.0 }),
  });

  const pinchDetectorsRef = useRef<Record<HandChannelId, PinchDetector>>({
    hand1: new PinchDetector({ startThreshold: 0.34, endThreshold: 0.48, ratioSmoothing: 0.7 }),
    hand2: new PinchDetector({ startThreshold: 0.34, endThreshold: 0.48, ratioSmoothing: 0.7 }),
  });

  const previousAnchorsRef = useRef<Record<HandChannelId, Point | null>>({
    hand1: null,
    hand2: null,
  });

  const trackingRef = useRef<TrackingSnapshot>(EMPTY_TRACKING);

  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<HandLandmarkDetector | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const isStoppingRef = useRef(false);
  const startRequestIdRef = useRef(0);
  const mockLandmarksProviderRef = useRef<(() => MockLandmarksInput) | null>(null);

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
    renderStrokesToCanvas(
      ctx,
      strokeStateRef.current.strokes,
      strokeStateRef.current.activeStrokes,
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
      studioRef.current
    );
  }, []);

  const syncCanvasResolution = useCallback(() => {
    const stage = stageRef.current;
    const artworkCanvas = artworkCanvasRef.current;
    const cursorCanvas = cursorCanvasRef.current;
    if (!stage || !artworkCanvas || !cursorCanvas) return;

    const rect = stage.getBoundingClientRect();
    const cssWidth = Math.max(1, Math.round(rect.width));
    const cssHeight = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    containerSizeRef.current = { width: cssWidth, height: cssHeight };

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

  const handleTrackingDropped = useCallback(() => {
    if (hasAnyActiveStroke(strokeStateRef.current)) {
      strokeStateRef.current = endAllActiveStrokes(strokeStateRef.current);
      syncStrokeCounts();
      redrawArtwork();
    }

    smoothersRef.current.hand1.reset();
    smoothersRef.current.hand2.reset();
    pinchDetectorsRef.current.hand1.reset();
    pinchDetectorsRef.current.hand2.reset();
    previousAnchorsRef.current = { hand1: null, hand2: null };

    if (trackingRef.current.handDetected || trackingRef.current.isPinching) {
      trackingRef.current = EMPTY_TRACKING;
      setTracking(EMPTY_TRACKING);
    }
    redrawCursor(EMPTY_TRACKING);
  }, [redrawArtwork, redrawCursor, syncStrokeCounts]);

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
      const nextAnchors: Record<HandChannelId, Point | null> = { hand1: null, hand2: null };

      for (const channel of channels) {
        const candidateIdx = assignments[channel];
        if (candidateIdx === null) {
          // Tracking dropped for this hand channel -> end its stroke immediately & reset smoother.
          if (strokeStateRef.current.activeStrokes[channel]) {
            strokeStateRef.current = endStroke(strokeStateRef.current, channel);
            artworkDirty = true;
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
          strokeStateRef.current = endStroke(strokeStateRef.current, channel);
          artworkDirty = true;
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
      setTracking(snapshot);

      if (artworkDirty) {
        syncStrokeCounts();
        redrawArtwork();
      }

      redrawCursor(snapshot);
    },
    [handleTrackingDropped, redrawArtwork, redrawCursor, syncStrokeCounts]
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

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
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
        video.videoWidth > 0
      ) {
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

  const startCamera = useCallback(async () => {
    if (cameraStatus === 'starting' || cameraStatus === 'active') {
      return;
    }

    const requestId = startRequestIdRef.current + 1;
    startRequestIdRef.current = requestId;

    setCameraError(null);
    setCameraStatus('starting');

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraError(mapCameraError(new DOMException('MediaDevices unavailable', 'UnsupportedError')));
      setCameraStatus('error');
      return;
    }

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (startRequestIdRef.current !== requestId) {
        for (const track of acquiredStream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = acquiredStream;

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
  }, [cameraStatus, releaseMediaStream, startDetectionLoop]);

  const undo = useCallback(() => {
    strokeStateRef.current = undoLastStroke(strokeStateRef.current);
    syncStrokeCounts();
    redrawArtwork();
  }, [redrawArtwork, syncStrokeCounts]);

  const redo = useCallback(() => {
    strokeStateRef.current = redoLastStroke(strokeStateRef.current);
    syncStrokeCounts();
    redrawArtwork();
  }, [redrawArtwork, syncStrokeCounts]);

  const clearCanvas = useCallback(() => {
    strokeStateRef.current = clearAllStrokes();
    syncStrokeCounts();
    redrawArtwork();
  }, [redrawArtwork, syncStrokeCounts]);

  const downloadPng = useCallback(async () => {
    const extraActive = [
      strokeStateRef.current.activeStrokes.hand1,
      strokeStateRef.current.activeStrokes.hand2,
    ].filter((s): s is NonNullable<typeof s> => s !== null && s.points.length > 0);

    const committed = [...strokeStateRef.current.strokes, ...extraActive];
    const { width, height } = containerSizeRef.current;
    const filename = await exportArtworkPng(committed, width, height);
    setExportNotice(`Saved ${filename}`);
  }, []);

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
    const handlePageHide = () => {
      handleTrackingDropped();
      releaseMediaStream();
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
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
  }, [redo, undo]);

  useEffect(() => {
    window.__AIR_WRITING_TEST_BRIDGE__ = {
      processLandmarks,
      setMockLandmarksProvider: (provider) => {
        mockLandmarksProviderRef.current = provider;
      },
      getState: () => ({
        cameraStatus,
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
    stageRef,
    artworkCanvasRef,
    cursorCanvasRef,
    cameraStatus,
    cameraError,
    brush,
    setBrush: updateBrush,
    studio,
    setStudio: updateStudio,
    strokeCount,
    activeStrokeCount,
    canRedo,
    hasArtwork: strokeCount > 0 || activeStrokeCount > 0,
    tracking,
    exportNotice,
    startCamera,
    stopCamera,
    undo,
    redo,
    clearCanvas,
    downloadPng,
  };
}
