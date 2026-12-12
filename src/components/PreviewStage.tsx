import {
  Camera,
  FlipHorizontal2,
  Grid3x3,
  Hand,
  Maximize2,
  Pencil,
  RefreshCw,
  Shapes,
  SunMedium,
  Video,
} from 'lucide-react';
import { useId, type RefObject } from 'react';
import type {
  BrushSettings,
  CameraDeviceOption,
  CameraErrorInfo,
  CameraStatus,
  DrawingMode,
  StudioSettings,
  TrackingUiStatus,
} from '../tracking/types';
import { FullscreenDock } from './FullscreenDock';

export interface PreviewStageProps {
  fullscreenHostRef: RefObject<HTMLDivElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  artworkCanvasRef: RefObject<HTMLCanvasElement | null>;
  cursorCanvasRef: RefObject<HTMLCanvasElement | null>;
  cameraStatus: CameraStatus;
  cameraError: CameraErrorInfo | null;
  cameras: readonly CameraDeviceOption[];
  selectedDeviceId: string;
  facingMode: 'user' | 'environment';
  brush: BrushSettings;
  mode: DrawingMode;
  trackingUiStatus: TrackingUiStatus;
  studio: StudioSettings;
  hasArtwork: boolean;
  canRedo: boolean;
  isFullscreen: boolean;
  isPseudoFullscreen: boolean;
  isFullscreenOptionsOpen: boolean;
  onToggleFullscreenOptions: (open: boolean) => void;
  onToggleFullscreen: () => void;
  onExitFullscreen: () => void;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onSwitchCamera: (deviceId: string) => void;
  onFlipFacing: () => void;
  onBrushChange: (next: BrushSettings) => void;
  onModeChange: (next: DrawingMode) => void;
  onStudioChange: (next: StudioSettings) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onDownloadPng: () => void;
  onSaveSnapshot: () => void;
}

export function PreviewStage({
  fullscreenHostRef,
  stageRef,
  videoRef,
  artworkCanvasRef,
  cursorCanvasRef,
  cameraStatus,
  cameraError,
  cameras,
  selectedDeviceId,
  facingMode,
  brush,
  mode,
  trackingUiStatus,
  studio,
  hasArtwork,
  canRedo,
  isFullscreen,
  isPseudoFullscreen,
  isFullscreenOptionsOpen,
  onToggleFullscreenOptions,
  onToggleFullscreen,
  onExitFullscreen,
  onStartCamera,
  onStopCamera,
  onSwitchCamera,
  onFlipFacing,
  onBrushChange,
  onModeChange,
  onStudioChange,
  onUndo,
  onRedo,
  onClear,
  onDownloadPng,
  onSaveSnapshot,
}: PreviewStageProps) {
  const cameraSelectId = useId();
  const showIdleOverlay = cameraStatus === 'idle';
  const showStartingOverlay = cameraStatus === 'starting';
  const showErrorOverlay = cameraStatus === 'error' && cameraError !== null;
  const showNoHandPill = cameraStatus === 'active' && !trackingUiStatus.handDetected;

  const videoClasses = [
    'camera-video',
    cameraStatus === 'active' ? 'is-visible' : '',
    studio.mirrored ? 'is-mirrored' : '',
    studio.dimVideo ? 'is-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const hostClasses = [
    'fullscreen-host',
    isFullscreen ? 'is-fullscreen' : '',
    isPseudoFullscreen ? 'is-pseudo-fullscreen' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="stage-column">
      <div className={hostClasses} ref={fullscreenHostRef}>
        <div className="preview-stage" ref={stageRef}>
      <video
        ref={videoRef}
        className={videoClasses}
        playsInline
        muted
        autoPlay
        aria-label={studio.mirrored ? 'Mirrored webcam preview' : 'Webcam preview'}
      />

      <canvas
        ref={artworkCanvasRef}
        className="overlay-canvas artwork-canvas"
        aria-label="Air Writing drawing canvas"
      />

      <canvas
        ref={cursorCanvasRef}
        className="overlay-canvas cursor-canvas"
        aria-hidden="true"
      />

      <div className="viewfinder-hud" aria-hidden="true">
        <span className="vf-corner vf-tl" />
        <span className="vf-corner vf-tr" />
        <span className="vf-corner vf-bl" />
        <span className="vf-corner vf-br" />
      </div>

      {cameraStatus === 'active' && (
        <div className="studio-tally" aria-hidden="true">
          <span className="tally-dot" />
          <span>
            Live
            {trackingUiStatus.handsDetectedCount > 0
              ? ` · ${trackingUiStatus.handsDetectedCount} ${trackingUiStatus.handsDetectedCount === 1 ? 'hand' : 'hands'}`
              : ''}
          </span>
        </div>
      )}

      {showIdleOverlay && (
        <div
          className={`stage-overlay ${hasArtwork ? 'stage-overlay-compact' : 'stage-overlay-centered'}`}
        >
          <div className="stage-card">
            {!hasArtwork ? (
              <>
                <h2 className="stage-title">Write in the air</h2>
                <p className="stage-copy">
                  Select Start Camera to turn either or both index fingertips into virtual
                  paintbrushes. Frames stay on your device.
                </p>
                <button type="button" className="btn btn-primary" onClick={onStartCamera}>
                  <Video size={16} strokeWidth={1.5} aria-hidden="true" />
                  Start Camera
                </button>
              </>
            ) : (
              <div className="stage-compact-row">
                <span>Camera paused, drawing preserved</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={onStartCamera}>
                  Resume Camera
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showStartingOverlay && (
        <div className="stage-overlay stage-overlay-centered" role="status" aria-live="polite">
          <div className="stage-card">
            <div className="spinner" aria-hidden="true" />
            <h2 className="stage-title">Starting camera</h2>
            <p className="stage-copy">
              Allow camera access if prompted while the local hand tracker loads.
            </p>
          </div>
        </div>
      )}

      {showErrorOverlay && cameraError && (
        <div className="stage-overlay stage-overlay-centered" role="alert">
          <div className="stage-card stage-card-error">
            <h2 className="stage-title">{cameraError.title}</h2>
            <p className="stage-copy">{cameraError.message}</p>
            <p className="stage-recovery">{cameraError.recoveryHint}</p>
            <button type="button" className="btn btn-primary" onClick={onStartCamera}>
              Try Again
            </button>
          </div>
        </div>
      )}

      {showNoHandPill && (
        <div className="stage-status-pill" role="status" aria-live="polite">
          <span className="status-dot status-dot-warn" aria-hidden="true" />
          No hand detected — hold one or both hands in view of the camera
        </div>
      )}
        </div>

        {isFullscreen && (
          <FullscreenDock
            isOpen={isFullscreenOptionsOpen}
            onToggleOpen={onToggleFullscreenOptions}
            cameraStatus={cameraStatus}
            facingMode={facingMode}
            brush={brush}
            mode={mode}
            studio={studio}
            hasArtwork={hasArtwork}
            canRedo={canRedo}
            onStartCamera={onStartCamera}
            onStopCamera={onStopCamera}
            onFlipFacing={onFlipFacing}
            onBrushChange={onBrushChange}
            onModeChange={onModeChange}
            onStudioChange={onStudioChange}
            onUndo={onUndo}
            onRedo={onRedo}
            onClear={onClear}
            onDownloadPng={onDownloadPng}
            onSaveSnapshot={onSaveSnapshot}
            onExitFullscreen={onExitFullscreen}
          />
        )}
      </div>

      <div className="viewfinder-bar" role="group" aria-label="Studio mode and viewfinder options">
        <div className="viewfinder-bar-left">
          <div className="mode-switch" role="group" aria-label="Drawing mode">
            <button
              type="button"
              className={`btn btn-chip${mode === 'draw' ? ' is-active' : ''}`}
              aria-pressed={mode === 'draw'}
              onClick={() => onModeChange('draw')}
            >
              <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />
              Draw
            </button>
            <button
              type="button"
              className={`btn btn-chip${mode === 'shape' ? ' is-active' : ''}`}
              aria-pressed={mode === 'shape'}
              onClick={() => onModeChange('shape')}
            >
              <Shapes size={16} strokeWidth={1.5} aria-hidden="true" />
              Shape
            </button>
          </div>
          {cameras.length > 1 && (
            <div className="camera-select-wrap">
              <label className="visually-hidden" htmlFor={cameraSelectId}>
                Select camera
              </label>
              <select
                id={cameraSelectId}
                className="camera-select"
                value={selectedDeviceId}
                onChange={(event) => onSwitchCamera(event.target.value)}
              >
                {cameras.map((cam) => (
                  <option key={cam.deviceId} value={cam.deviceId}>
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="viewfinder-bar-controls">
          <button
            type="button"
            className={`btn btn-chip${studio.showGrid ? ' is-active' : ''}`}
            aria-pressed={studio.showGrid}
            onClick={() => onStudioChange({ ...studio, showGrid: !studio.showGrid })}
          >
            <Grid3x3 size={16} strokeWidth={1.5} aria-hidden="true" />
            Grid
          </button>
          <button
            type="button"
            className={`btn btn-chip${studio.showSkeleton ? ' is-active' : ''}`}
            aria-pressed={studio.showSkeleton}
            onClick={() => onStudioChange({ ...studio, showSkeleton: !studio.showSkeleton })}
          >
            <Hand size={16} strokeWidth={1.5} aria-hidden="true" />
            Skeleton
          </button>
          <button
            type="button"
            className={`btn btn-chip${studio.dimVideo ? ' is-active' : ''}`}
            aria-pressed={studio.dimVideo}
            aria-label="Dim video feed"
            onClick={() => onStudioChange({ ...studio, dimVideo: !studio.dimVideo })}
          >
            <SunMedium size={16} strokeWidth={1.5} aria-hidden="true" />
            Dim
          </button>
          <button
            type="button"
            className={`btn btn-chip${studio.mirrored ? ' is-active' : ''}`}
            aria-pressed={studio.mirrored}
            onClick={() => onStudioChange({ ...studio, mirrored: !studio.mirrored })}
          >
            <FlipHorizontal2 size={16} strokeWidth={1.5} aria-hidden="true" />
            Mirror
          </button>
          <button
            type="button"
            className="btn btn-chip mobile-only-flip"
            onClick={onFlipFacing}
            disabled={cameraStatus !== 'active'}
            aria-label={`Switch to ${facingMode === 'user' ? 'rear' : 'front'} camera`}
          >
            <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
            {facingMode === 'user' ? 'Rear' : 'Front'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onSaveSnapshot}
            disabled={cameraStatus !== 'active'}
            title="Download photo composite with video and strokes"
          >
            <Camera size={16} strokeWidth={1.5} aria-hidden="true" />
            Snapshot
          </button>
          <button
            type="button"
            className="btn btn-chip"
            onClick={onToggleFullscreen}
            aria-pressed={isFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            <Maximize2 size={16} strokeWidth={1.5} aria-hidden="true" />
            Fullscreen
          </button>
        </div>
      </div>
    </div>
  );
}
