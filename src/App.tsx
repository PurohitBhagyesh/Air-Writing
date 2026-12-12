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
    return { label: `Drawing (pinched)${handSuffix}`, state: 'drawing' };
  }
  return { label: `Hovering (brush lifted)${handSuffix}`, state: 'hovering' };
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
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 17c2.5-6 5-9 7.5-9S15 15 17 15s3-3 3-6" strokeLinecap="round" />
              <circle cx="20" cy="7" r="2" fill="currentColor" />
            </svg>
          </span>
          <div className="brand-copy">
            <h1 className="app-title">Air Writing</h1>
            <span className="brand-subtitle">Camera Studio · Dual-Hand</span>
          </div>
        </div>

        <div className="header-meta">
          <span className={`brush-badge brush-badge-${brushStatus.state}`} role="status" aria-live="polite">
            <span className="brush-badge-dot" aria-hidden="true" />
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
          studio={studio}
          hasArtwork={hasArtwork}
          canRedo={canRedo}
          onStartCamera={startCamera}
          onStopCamera={stopCamera}
          onBrushChange={setBrush}
          onStudioChange={setStudio}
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
          />

          <aside className="guide-panel" aria-label="Studio monitor and gesture guide">
            <div className="guide-card guide-primary">
              <h2 className="guide-heading">Studio Guide</h2>
              <p className="guide-instruction">Pinch to draw. Release to move.</p>
              <ul className="guide-steps">
                <li>
                  <span className="legend-dot legend-hover" aria-hidden="true" />
                  <div>
                    <strong>Hovering</strong>
                    <span>Open thumb and index finger to aim the ring cursor.</span>
                  </div>
                </li>
                <li>
                  <span
                    className="legend-dot legend-draw"
                    style={{ backgroundColor: brush.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <strong>Drawing (1 or 2 hands)</strong>
                    <span>Pinch with either hand—or draw with both hands simultaneously.</span>
                  </div>
                </li>
              </ul>
            </div>

            <div className="guide-card guide-hands">
              <h2 className="guide-heading">Hand Channels</h2>
              <div className="hand-channel-row">
                <span className="hand-channel-name">Hand 1</span>
                <span className={`hand-pill hand-pill-${hand1Badge.tone}`} data-testid="hand1-status">
                  {hand1Badge.label}
                </span>
              </div>
              <div className="hand-channel-row">
                <span className="hand-channel-name">Hand 2</span>
                <span className={`hand-pill hand-pill-${hand2Badge.tone}`} data-testid="hand2-status">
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
                <span className="stat-value stat-kbd">⌘/Ctrl+Z · ⇧Z</span>
              </div>
              <div className="stat-row">
                <span className="stat-label">Privacy</span>
                <span className="stat-value">100% on-device</span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

export default App;
