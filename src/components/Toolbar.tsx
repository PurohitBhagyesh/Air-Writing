import { Copy, Download, Redo2, Trash2, Undo2, Video, VideoOff } from 'lucide-react';
import { useId } from 'react';
import { BRUSH_COLORS } from '../drawing/palette';
import type { BrushSettings, CameraStatus } from '../tracking/types';

export interface ToolbarProps {
  cameraStatus: CameraStatus;
  brush: BrushSettings;
  hasArtwork: boolean;
  canRedo: boolean;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onBrushChange: (next: BrushSettings) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onDownloadPng: () => void;
  onCopyPng: () => void;
}

export function Toolbar({
  cameraStatus,
  brush,
  hasArtwork,
  canRedo,
  onStartCamera,
  onStopCamera,
  onBrushChange,
  onUndo,
  onRedo,
  onClear,
  onDownloadPng,
  onCopyPng,
}: ToolbarProps) {
  const sizeSliderId = useId();
  const customColorId = useId();

  const isCameraRunning = cameraStatus === 'active' || cameraStatus === 'starting';

  return (
    <section className="toolbar" aria-label="Studio camera and brush controls">
      <div className="toolbar-group toolbar-camera">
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
            <span className="custom-color-ring" aria-hidden="true">
              +
            </span>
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

      <div className="toolbar-group toolbar-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onUndo}
          disabled={!hasArtwork}
        >
          <Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />
          Undo Last Stroke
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
          Clear Canvas
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Copy transparent PNG"
          title="Copy transparent PNG to clipboard"
          onClick={onCopyPng}
          disabled={!hasArtwork}
        >
          <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
          Copy PNG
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
    </section>
  );
}
