import type { RefObject } from 'react';
import type {
  CameraErrorInfo,
  CameraStatus,
  StudioSettings,
  TrackingSnapshot,
} from '../tracking/types';

export interface PreviewStageProps {
  stageRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  artworkCanvasRef: RefObject<HTMLCanvasElement | null>;
  cursorCanvasRef: RefObject<HTMLCanvasElement | null>;
  cameraStatus: CameraStatus;
  cameraError: CameraErrorInfo | null;
  tracking: TrackingSnapshot;
  studio: StudioSettings;
  hasArtwork: boolean;
  onStartCamera: () => void;
}

export function PreviewStage({
  stageRef,
  videoRef,
  artworkCanvasRef,
  cursorCanvasRef,
  cameraStatus,
  cameraError,
  tracking,
  studio,
  hasArtwork,
  onStartCamera,
}: PreviewStageProps) {
  const showIdleOverlay = cameraStatus === 'idle';
  const showStartingOverlay = cameraStatus === 'starting';
  const showErrorOverlay = cameraStatus === 'error' && cameraError !== null;
  const showNoHandPill = cameraStatus === 'active' && !tracking.handDetected;

  const videoClasses = [
    'camera-video',
    cameraStatus === 'active' ? 'is-visible' : '',
    studio.mirrored ? 'is-mirrored' : '',
    studio.dimVideo ? 'is-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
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

      {/* Studio viewfinder framing brackets and live tally */}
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
            STUDIO LIVE
            {tracking.handsDetectedCount > 0
              ? ` · ${tracking.handsDetectedCount} ${tracking.handsDetectedCount === 1 ? 'HAND' : 'HANDS'}`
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
                <p className="stage-eyebrow">Air Writing Studio · Dual-Hand Ready</p>
                <h2 className="stage-title">Ready to write in the air</h2>
                <p className="stage-copy">
                  Select <strong>Start Camera</strong> to turn either or both index fingertips
                  into virtual paintbrushes. Video stays strictly on your device.
                </p>
                <button type="button" className="btn btn-primary" onClick={onStartCamera}>
                  Start Camera
                </button>
              </>
            ) : (
              <div className="stage-compact-row">
                <span>Camera on standby — your artwork is preserved.</span>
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
            <h2 className="stage-title">Initializing camera studio…</h2>
            <p className="stage-copy">
              Allow camera access if prompted while the local dual-hand tracker loads.
            </p>
          </div>
        </div>
      )}

      {showErrorOverlay && cameraError && (
        <div className="stage-overlay stage-overlay-centered" role="alert">
          <div className="stage-card stage-card-error">
            <p className="stage-eyebrow stage-eyebrow-error">Camera unavailable</p>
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
  );
}
