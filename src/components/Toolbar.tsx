import { Copy, Download, Redo2, Share2, Trash2, Undo2, Video, VideoOff } from 'lucide-react';
import { useId } from 'react';
import type { BrushSettings, CameraStatus } from '../tracking/types';
import { BrushColorControl } from './BrushColorControl';

export interface ToolbarProps {
  cameraStatus: CameraStatus;
  brush: BrushSettings;
  hasArtwork: boolean;
  canRedo: boolean;
  isShareOpen: boolean;
  roomParticipantCount: number;
  onToggleShare: () => void;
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
  isShareOpen,
  roomParticipantCount,
  onToggleShare,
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
        <BrushColorControl brush={brush} onBrushChange={onBrushChange} />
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
        <button
          type="button"
          className={`btn ${isShareOpen ? 'btn-chip is-active' : 'btn-primary'}`}
          aria-pressed={isShareOpen}
          onClick={onToggleShare}
          data-testid="share-canvas-toggle"
        >
          <Share2 size={16} strokeWidth={1.5} aria-hidden="true" />
          Share Canvas
          {roomParticipantCount > 0 && (
            <span className="toolbar-room-badge">{roomParticipantCount}/2</span>
          )}
        </button>
      </div>
    </section>
  );
}
