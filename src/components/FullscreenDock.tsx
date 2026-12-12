import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  FlipHorizontal2,
  Grid3x3,
  Hand,
  Minimize2,
  Pencil,
  Redo2,
  RefreshCw,
  Shapes,
  Share2,
  SunMedium,
  Trash2,
  Undo2,
  Video,
  VideoOff,
} from 'lucide-react';
import { useId } from 'react';
import type {
  BrushSettings,
  CameraStatus,
  DrawingMode,
  StudioSettings,
} from '../tracking/types';
import { BrushColorControl } from './BrushColorControl';

export interface FullscreenDockProps {
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  isShareOpen: boolean;
  roomParticipantCount: number;
  onToggleShare: () => void;
  cameraStatus: CameraStatus;
  facingMode: 'user' | 'environment';
  brush: BrushSettings;
  mode: DrawingMode;
  studio: StudioSettings;
  hasArtwork: boolean;
  canRedo: boolean;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onFlipFacing: () => void;
  onBrushChange: (next: BrushSettings) => void;
  onModeChange: (next: DrawingMode) => void;
  onStudioChange: (next: StudioSettings) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onDownloadPng: () => void;
  onSaveSnapshot: () => void;
  onExitFullscreen: () => void;
}

export function FullscreenDock({
  isOpen,
  onToggleOpen,
  isShareOpen,
  roomParticipantCount,
  onToggleShare,
  cameraStatus,
  facingMode,
  brush,
  mode,
  studio,
  hasArtwork,
  canRedo,
  onStartCamera,
  onStopCamera,
  onFlipFacing,
  onBrushChange,
  onModeChange,
  onStudioChange,
  onUndo,
  onRedo,
  onClear,
  onDownloadPng,
  onSaveSnapshot,
  onExitFullscreen,
}: FullscreenDockProps) {
  const drawerId = useId();
  const sizeSliderId = useId();
  const isCameraRunning = cameraStatus === 'active' || cameraStatus === 'starting';

  return (
    <div
      className={`fullscreen-dock${isOpen ? ' is-open' : ' is-collapsed'}`}
      data-testid="fullscreen-dock"
    >
      <div className="dock-handle-row">
        <button
          type="button"
          className="dock-handle"
          aria-expanded={isOpen}
          aria-controls={drawerId}
          onClick={() => onToggleOpen(!isOpen)}
        >
          {isOpen ? (
            <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <ChevronUp size={16} strokeWidth={1.5} aria-hidden="true" />
          )}
          <span>{isOpen ? 'Hide options' : 'Options'}</span>
        </button>

        <button
          type="button"
          className={`dock-share-pill${isShareOpen ? ' is-active' : ''}`}
          aria-pressed={isShareOpen}
          onClick={onToggleShare}
          data-testid="dock-share-toggle"
        >
          <Share2 size={15} strokeWidth={1.5} aria-hidden="true" />
          <span>{roomParticipantCount > 0 ? `Share ${roomParticipantCount}/2` : 'Share'}</span>
        </button>

        <button
          type="button"
          className="dock-exit-pill"
          onClick={onExitFullscreen}
          aria-label="Exit fullscreen"
        >
          <Minimize2 size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>Exit</span>
        </button>
      </div>

      <section
        id={drawerId}
        className="dock-drawer"
        aria-label="Fullscreen studio options"
        aria-hidden={!isOpen}
        inert={!isOpen ? true : undefined}
      >
        <div className="dock-slider-track">
          <div className="dock-group" role="group" aria-label="Fullscreen brush color">
            <span className="control-label">Ink</span>
            <BrushColorControl brush={brush} onBrushChange={onBrushChange} />
          </div>

          <div className="dock-group">
            <label className="control-label" htmlFor={sizeSliderId}>
              Size
              <span className="size-value">{brush.size}px</span>
            </label>
            <input
              id={sizeSliderId}
              className="size-slider"
              type="range"
              min={4}
              max={32}
              step={2}
              value={brush.size}
              aria-valuetext={`${brush.size} pixels`}
              onChange={(event) =>
                onBrushChange({ ...brush, size: Number(event.target.value) })
              }
            />
          </div>

          <div className="toolbar-divider" aria-hidden="true" />

          <div className="dock-group" role="group" aria-label="Fullscreen viewfinder options">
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
          </div>

          <div className="toolbar-divider" aria-hidden="true" />

          <div className="dock-group">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onUndo}
              disabled={!hasArtwork}
            >
              <Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onRedo}
              disabled={!canRedo}
            >
              <Redo2 size={16} strokeWidth={1.5} aria-hidden="true" />
              Redo
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClear}
              disabled={!hasArtwork}
            >
              <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
              Clear
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onSaveSnapshot}
              disabled={cameraStatus !== 'active'}
            >
              <Camera size={16} strokeWidth={1.5} aria-hidden="true" />
              Snapshot
            </button>
            <button
              type="button"
              className="btn btn-accent"
              onClick={onDownloadPng}
              disabled={!hasArtwork}
            >
              <Download size={16} strokeWidth={1.5} aria-hidden="true" />
              Download PNG
            </button>
          </div>
        </div>
      </section>

      {/* Primary camera-style bottom bar: Left = Rear/Front, Center = Start/Stop Camera, Right = Mode */}
      <div className="dock-camera-bar" role="group" aria-label="Primary camera controls">
        <button
          type="button"
          className="dock-icon-btn"
          data-testid="dock-flip-camera"
          onClick={onFlipFacing}
          disabled={cameraStatus !== 'active'}
          aria-label={
            facingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'
          }
          title={facingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'}
        >
          <RefreshCw size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`dock-shutter-btn${isCameraRunning ? ' is-live' : ''}`}
          data-testid="dock-camera-toggle"
          onClick={isCameraRunning ? onStopCamera : onStartCamera}
          aria-label={isCameraRunning ? 'Stop Camera' : 'Start Camera'}
          aria-pressed={isCameraRunning}
          title={isCameraRunning ? 'Stop Camera' : 'Start Camera'}
        >
          {isCameraRunning ? (
            <VideoOff size={22} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Video size={22} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className={`dock-icon-btn${mode === 'shape' ? ' is-shape' : ''}`}
          data-testid="dock-mode-toggle"
          onClick={() => onModeChange(mode === 'draw' ? 'shape' : 'draw')}
          aria-label={
            mode === 'draw'
              ? 'Drawing mode: Draw. Click to switch to Shape'
              : 'Drawing mode: Shape. Click to switch to Draw'
          }
          aria-pressed={mode === 'shape'}
          title={mode === 'draw' ? 'Draw mode (click for Shape)' : 'Shape mode (click for Draw)'}
        >
          {mode === 'shape' ? (
            <Shapes size={20} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Pencil size={20} strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
