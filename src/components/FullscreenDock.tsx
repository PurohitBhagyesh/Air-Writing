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
          <div className="dock-group">
            {isCameraRunning ? (
              <button type="button" className="btn btn-danger" onClick={onStopCamera}>
                <VideoOff size={16} strokeWidth={1.5} aria-hidden="true" />
                Stop Camera
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={onStartCamera}>
                <Video size={16} strokeWidth={1.5} aria-hidden="true" />
                Start Camera
              </button>
            )}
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
          </div>

          <div className="toolbar-divider" aria-hidden="true" />

          <div className="mode-switch" role="group" aria-label="Fullscreen drawing mode">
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

          <div className="toolbar-divider" aria-hidden="true" />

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
    </div>
  );
}
