import { useId } from 'react';
import { BRUSH_COLORS } from '../drawing/palette';
import type { BrushSettings, CameraStatus, StudioSettings } from '../tracking/types';

export interface ToolbarProps {
  cameraStatus: CameraStatus;
  brush: BrushSettings;
  studio: StudioSettings;
  hasArtwork: boolean;
  canRedo: boolean;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onBrushChange: (next: BrushSettings) => void;
  onStudioChange: (next: StudioSettings) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onDownloadPng: () => void;
}

export function Toolbar({
  cameraStatus,
  brush,
  studio,
  hasArtwork,
  canRedo,
  onStartCamera,
  onStopCamera,
  onBrushChange,
  onStudioChange,
  onUndo,
  onRedo,
  onClear,
  onDownloadPng,
}: ToolbarProps) {
  const sizeSliderId = useId();
  const customColorId = useId();

  const isCameraRunning = cameraStatus === 'active' || cameraStatus === 'starting';

  return (
    <section className="toolbar" aria-label="Studio camera and brush controls">
      <div className="toolbar-group toolbar-camera">
        {isCameraRunning ? (
          <button type="button" className="btn btn-danger" onClick={onStopCamera}>
            <span className="btn-dot btn-dot-live" aria-hidden="true" />
            Stop Camera
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onStartCamera}>
            <svg className="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14v-4z" />
              <rect x="3" y="6" width="12" height="12" rx="2" />
            </svg>
            Start Camera
          </button>
        )}
      </div>

      <div className="toolbar-divider" aria-hidden="true" />

      <div className="toolbar-group toolbar-colors" role="group" aria-label="Brush color">
        <span className="control-label">Ink</span>
        <div className="swatch-row">
          {BRUSH_COLORS.map((preset) => {
            const isSelected = brush.color.toLowerCase() === preset.value.toLowerCase();
            return (
              <button
                key={preset.value}
                type="button"
                className={`color-swatch${isSelected ? ' is-selected' : ''}`}
                style={{ '--swatch-color': preset.value } as React.CSSProperties}
                aria-label={`Brush color ${preset.name}`}
                aria-pressed={isSelected}
                onClick={() => onBrushChange({ ...brush, color: preset.value })}
              />
            );
          })}
          <label className="custom-color-picker" htmlFor={customColorId} title="Custom brush color">
            <span className="visually-hidden">Custom brush color</span>
            <input
              id={customColorId}
              type="color"
              value={brush.color}
              onChange={(event) => onBrushChange({ ...brush, color: event.target.value })}
            />
            <span
              className="custom-color-ring"
              style={{ backgroundColor: brush.color }}
              aria-hidden="true"
            />
          </label>
        </div>
      </div>

      <div className="toolbar-divider" aria-hidden="true" />

      <div className="toolbar-group toolbar-size">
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

      <div className="toolbar-group toolbar-studio" role="group" aria-label="Studio viewfinder options">
        <button
          type="button"
          className={`btn btn-chip${studio.showGrid ? ' is-active' : ''}`}
          aria-pressed={studio.showGrid}
          onClick={() => onStudioChange({ ...studio, showGrid: !studio.showGrid })}
        >
          Grid
        </button>
        <button
          type="button"
          className={`btn btn-chip${studio.showSkeleton ? ' is-active' : ''}`}
          aria-pressed={studio.showSkeleton}
          onClick={() => onStudioChange({ ...studio, showSkeleton: !studio.showSkeleton })}
        >
          Skeleton
        </button>
        <button
          type="button"
          className={`btn btn-chip${studio.dimVideo ? ' is-active' : ''}`}
          aria-pressed={studio.dimVideo}
          onClick={() => onStudioChange({ ...studio, dimVideo: !studio.dimVideo })}
        >
          Dim Feed
        </button>
        <button
          type="button"
          className={`btn btn-chip${studio.mirrored ? ' is-active' : ''}`}
          aria-pressed={studio.mirrored}
          onClick={() => onStudioChange({ ...studio, mirrored: !studio.mirrored })}
        >
          Mirror
        </button>
      </div>

      <div className="toolbar-group toolbar-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onUndo}
          disabled={!hasArtwork}
        >
          Undo Last Stroke
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onRedo}
          disabled={!canRedo}
        >
          Redo
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onClear}
          disabled={!hasArtwork}
        >
          Clear Canvas
        </button>
        <button
          type="button"
          className="btn btn-accent"
          onClick={onDownloadPng}
          disabled={!hasArtwork}
        >
          Download PNG
        </button>
      </div>
    </section>
  );
}
