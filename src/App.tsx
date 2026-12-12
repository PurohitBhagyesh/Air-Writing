import { PenTool } from 'lucide-react';
import { PreviewStage } from './components/PreviewStage';
import { Toolbar } from './components/Toolbar';
import { useAirWritingController } from './hooks/useAirWritingController';
import type { HandChannelMode } from './tracking/types';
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
  mode: HandChannelMode
): { label: string; tone: HandChannelMode } {
  if (cameraStatus !== 'active' || mode === 'idle') {
    return { label: 'Standby', tone: 'idle' };
  }
  if (mode === 'drawing') {
    return { label: 'Drawing', tone: 'drawing' };
  }
  return { label: 'Hovering', tone: 'hovering' };
}

export function App() {
  const {
    videoRef,
    fullscreenHostRef,
    stageRef,
    artworkCanvasRef,
    cursorCanvasRef,
    isFullscreen,
    isPseudoFullscreen,
    isFullscreenOptionsOpen,
    setIsFullscreenOptionsOpen,
    toggleFullscreen,
    exitFullscreen,
    cameraStatus,
    cameraError,
    cameras,
    selectedDeviceId,
    brush,
    setBrush,
    mode,
    setMode,
    studio,
    setStudio,
    strokeCount,
    activeStrokeCount,
    canRedo,
    hasArtwork,
    trackingUiStatus,
    exportNotice,
    startCamera,
    stopCamera,
    switchCamera,
    flipCameraFacing,
    facingMode,
    undo,
    redo,
    clearCanvas,
    downloadPng,
    copyPng,
    saveSnapshot,
  } = useAirWritingController({
    initialColor: '#22d3ee',
    initialSize: 10,
  });

  const brushStatus = getBrushStatusText(
    cameraStatus,
    trackingUiStatus.handDetected,
    trackingUiStatus.isPinching,
    trackingUiStatus.handsDetectedCount
  );

  const hand1Badge = getHandChannelBadge(cameraStatus, trackingUiStatus.hand1Mode);
  const hand2Badge = getHandChannelBadge(cameraStatus, trackingUiStatus.hand2Mode);

  return (
    <div className="app-shell">
      <a href="#studio-workspace" className="skip-link visually-hidden">
        Skip to studio controls
      </a>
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

      <main id="studio-workspace" className="workspace" tabIndex={-1}>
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
          onCopyPng={copyPng}
        />

        <div className="stage-grid">
          <PreviewStage
            fullscreenHostRef={fullscreenHostRef}
            stageRef={stageRef}
            videoRef={videoRef}
            artworkCanvasRef={artworkCanvasRef}
            cursorCanvasRef={cursorCanvasRef}
            cameraStatus={cameraStatus}
            cameraError={cameraError}
            cameras={cameras}
            selectedDeviceId={selectedDeviceId}
            facingMode={facingMode}
            brush={brush}
            mode={mode}
            trackingUiStatus={trackingUiStatus}
            studio={studio}
            hasArtwork={hasArtwork}
            canRedo={canRedo}
            isFullscreen={isFullscreen}
            isPseudoFullscreen={isPseudoFullscreen}
            isFullscreenOptionsOpen={isFullscreenOptionsOpen}
            onToggleFullscreenOptions={setIsFullscreenOptionsOpen}
            onToggleFullscreen={toggleFullscreen}
            onExitFullscreen={exitFullscreen}
            onStartCamera={startCamera}
            onStopCamera={stopCamera}
            onSwitchCamera={switchCamera}
            onFlipFacing={flipCameraFacing}
            onBrushChange={setBrush}
            onModeChange={setMode}
            onStudioChange={setStudio}
            onUndo={undo}
            onRedo={redo}
            onClear={clearCanvas}
            onDownloadPng={downloadPng}
            onSaveSnapshot={saveSnapshot}
          />

          <aside className="guide-panel" aria-label="Studio monitor and gesture guide">
            <div className="guide-card guide-card-teal">
              <h2 className="guide-heading">Gesture guide</h2>
              <p className="guide-instruction">
                Pinch to draw.{' '}
                <br />
                Release to move.
              </p>
              <ul className="guide-steps">
                <li>
                  <span className="legend-dot legend-hover" aria-hidden="true" />
                  <div>
                    <strong>Hovering</strong>
                    <span>Keep fingers open to aim the cursor</span>
                  </div>
                </li>
                <li>
                  <span
                    className="legend-dot legend-draw"
                    style={{ backgroundColor: brush.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <strong>{mode === 'shape' ? 'Shape snap' : 'Drawing'}</strong>
                    <span>
                      {mode === 'shape'
                        ? 'Draw a rough circle, square, triangle, or line and release to snap'
                        : 'Pinch thumb and index with one or both hands'}
                    </span>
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
                <span className="stat-label">Mode</span>
                <span className="stat-value" data-testid="active-mode">
                  {mode === 'shape' ? 'Shape' : 'Draw'}
                </span>
              </div>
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
