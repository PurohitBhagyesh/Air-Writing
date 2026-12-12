export interface Point {
  x: number;
  y: number;
}

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface DetectedHandInput {
  landmarks: readonly NormalizedLandmark[];
  handedness?: string;
}

export type HandChannelId = 'hand1' | 'hand2';

export interface VideoDimensions {
  width: number;
  height: number;
}

export interface ContainerDimensions {
  width: number;
  height: number;
}

export interface BrushSettings {
  color: string;
  size: number;
}

export interface StudioSettings {
  mirrored: boolean;
  showGrid: boolean;
  showSkeleton: boolean;
  dimVideo: boolean;
}

export type DrawingMode = 'draw' | 'shape';

export type ShapeKind =
  | 'line'
  | 'arrow'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'rectangle'
  | 'square'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'star';

export interface Stroke {
  id: string;
  color: string;
  size: number;
  points: Point[];
  handId?: HandChannelId;
  shapeKind?: ShapeKind;
}

export type CameraStatus = 'idle' | 'starting' | 'active' | 'error';

export type CameraErrorKind =
  | 'permission-denied'
  | 'no-camera'
  | 'camera-in-use'
  | 'camera-disconnected'
  | 'unsupported'
  | 'tracker-load-failed'
  | 'unknown';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export type HandChannelMode = 'idle' | 'hovering' | 'drawing';

export interface TrackingUiStatus {
  handDetected: boolean;
  isPinching: boolean;
  handsDetectedCount: number;
  hand1Mode: HandChannelMode;
  hand2Mode: HandChannelMode;
}

export interface CameraErrorInfo {
  kind: CameraErrorKind;
  title: string;
  message: string;
  recoveryHint: string;
}

export interface HandCursorSnapshot {
  handId: HandChannelId;
  handDetected: boolean;
  isPinching: boolean;
  pinchRatio: number | null;
  cursor: Point | null;
  thumbTip: Point | null;
  indexTip: Point | null;
  skeleton: Point[] | null;
}

export interface TrackingSnapshot {
  handDetected: boolean;
  isPinching: boolean;
  handsDetectedCount: number;
  pinchRatio: number | null;
  cursor: Point | null;
  thumbTip: Point | null;
  indexTip: Point | null;
  hands: Record<HandChannelId, HandCursorSnapshot>;
}
