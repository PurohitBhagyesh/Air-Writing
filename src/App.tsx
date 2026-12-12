import { PenTool } from 'lucide-react';
import { PreviewStage } from './components/PreviewStage';
import { Toolbar } from './components/Toolbar';
import { useAirWritingController } from './hooks/useAirWritingController';
import type { HandCursorSnapshot } from './tracking/types';
import './App.css';

function getBrushStatusText(
  cameraStatus: string,
  handDetected: boolean,
  isPinching: boolean,
  handsDetectedCount: number
): { label: string; state: 'idle' | 'searching' | 'hovering' | 'drawing' } {
  if (cameraStatus !== 'active') {
    return { label: 'Camera off', state: 'idle' };
  }
  if (!handDetected) {
    return { label: 'No hand detected', state: 'searching' };
  }
  const handSuffix = handsDetectedCount === 2 ? ' · 2 hands' : '';
  if (isPinching) {
    return { label: `Drawing${handSuffix}`, state: 'drawing' };
  }
  return { label: `Hovering${handSuffix}`, state: 'hovering' };
}

function getHandChannelBadge(
  cameraStatus: string,
  hand: HandCursorSnapshot
): { label: string; tone: 'idle' | 'hovering' | 'drawing' } {
  if (cameraStatus !== 'active' || !hand.handDetected) {
    return { label: 'Standby', tone: 'idle' };
  }
  if (hand.isPinching) {
    return { label: 'Drawing', tone: 'drawing' };
  }
  return { label: 'Hovering', tone: 'hovering' };
}

export function App() {
  const {
    videoRef,
    stageRef,
    artworkCanvasRef,
    cursorCanvasRef,
    cameraStatus,
    cameraError,
    brush,
    setBrush,
    studio,
    setStudio,
    strokeCount,
    activeStrokeCount,
    canRedo,
    hasArtwork,
    tracking,
    exportNotice,
    startCamera,
    stopCamera,
    undo,
    redo,
    clearCanvas,
    downloadPng,
  } = useAirWritingController({
    initialColor: '#22d3ee',
    initialSize: 10,
  });

  const brushStatus = getBrushStatusText(
    cameraStatus,
    tracking.handDetected,
    tracking.isPinching,
    tracking.handsDetectedCount
  );

  const hand1Badge = getHandChannelBadge(cameraStatus, tracking.hands.hand1);
  const hand2Badge = getHandChannelBadge(cameraStatus, tracking.hands.hand2);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <PenTool size={16} strokeWidth={1.5} />
          </span>
          <div className="brand-copy">
            <h1 className="app-title">Air Writing</h1>
            <span className="brand-subtitle">Dual-hand camera studio</span>
          </div>
        </div>

        <div className="header-meta">
          <span className={`status-tag status-tag-${brushStatus.state}`} role="status" aria-live="polite">
            <span className="status-tag-dot" aria-hidden="true" />
            {brushStatus.label}
          </span>
          {exportNotice && (
            <span className="export-toast" role="status" aria-live="polite">
              {exportNotice}
            </span>
          )}
        </div>
      </header>

      <main className="workspace">
        <Toolbar
          cameraStatus={cameraStatus}
          brush={brush}
          hasArtwork={hasArtwork}
          canRedo={canRedo}
          onStartCamera={startCamera}
          onStopCamera={stopCamera}
          onBrushChange={setBrush}
          onUndo={undo}
          onRedo={redo}
          onClear={clearCanvas}
          onDownloadPng={downloadPng}
        />

        <div className="stage-grid">
          <PreviewStage
            stageRef={stageRef}
            videoRef={videoRef}
            artworkCanvasRef={artworkCanvasRef}
            cursorCanvasRef={cursorCanvasRef}
            cameraStatus={cameraStatus}
            cameraError={cameraError}
            tracking={tracking}
            studio={studio}
            hasArtwork={hasArtwork}
            onStartCamera={startCamera}
            onStudioChange={setStudio}
          />

          <aside className="guide-panel" aria-label="Studio monitor and gesture guide">
            <div className="guide-card guide-card-teal">
              <h2 className="guide-heading">Gesture guide</h2>
              <p className="guide-instruction">Pinch to draw. Release to move.</p>
              <ul className="guide-steps">
                <li>
                  <span className="legend-dot legend-hover" aria-hidden="true" />
                  <div>
                    <strong>Hovering</strong>
                    <span>Open thumb and index finger to position the cursor</span>
                  </div>
                </li>
                <li>
                  <span
                    className="legend-dot legend-draw"
                    style={{ backgroundColor: brush.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <strong>Drawing</strong>
                    <span>Pinch with one or both hands to paint simultaneously</span>
                  </div>
                </li>
              </ul>
            </div>

            <div className="guide-card guide-hands">
              <h2 className="guide-heading">Hand channels</h2>
              <div className="hand-channel-row">
                <span className="hand-channel-name">Hand 1</span>
                <span className={`hand-tag hand-tag-${hand1Badge.tone}`} data-testid="hand1-status">
                  {hand1Badge.label}
                </span>
              </div>
              <div className="hand-channel-row">
                <span className="hand-channel-name">Hand 2</span>
                <span className={`hand-tag hand-tag-${hand2Badge.tone}`} data-testid="hand2-status">
                  {hand2Badge.label}
                </span>
              </div>
            </div>

            <div className="guide-card guide-stats">
              <div className="stat-row">
                <span className="stat-label">Strokes</span>
                <span className="stat-value" data-testid="stroke-count">
                  {strokeCount + activeStrokeCount}
                </span>
              </div>
              <div className="stat-row">
                <span className="stat-label">Active brush</span>
                <span className="stat-value stat-brush-preview">
                  <span
                    className="stat-color-chip"
                    style={{ backgroundColor: brush.color }}
                    aria-hidden="true"
                  />
                  {brush.size}px
                </span>
              </div>
              <div className="stat-row">
                <span className="stat-label">Shortcuts</span>
                <span className="kbd-group">
                  <kbd className="kbd-cap">⌘Z</kbd>
                  <kbd className="kbd-cap">⇧⌘Z</kbd>
                </span>
              </div>
              <div className="stat-row">
                <span className="stat-label">Processing</span>
                <span className="stat-value">On-device</span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

export default App;
