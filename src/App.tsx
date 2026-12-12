import { useEffect, useRef, useState } from 'react';
import type { RemoteCursorPayload } from './collab/types';
import { FullscreenDock } from './components/FullscreenDock';
import { PreviewStage } from './components/PreviewStage';
import { ShareRoomPanel } from './components/ShareRoomPanel';
import { Toolbar } from './components/Toolbar';
import { useAirWritingController } from './hooks/useAirWritingController';
import { useShareRoom } from './hooks/useShareRoom';
import type { HandChannelMode, Stroke } from './tracking/types';
import './App.css';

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
  const [shareMobileView, setShareMobileView] = useState<'split' | 'board' | 'chat'>('split');
  const syncStrokesCallbackRef = useRef<(strokes: Stroke[]) => void>(() => {});
  const syncCursorCallbackRef = useRef<(payload: RemoteCursorPayload) => void>(() => {});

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
    localVideoStream,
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
    setRemoteOverlay,
    getLocalStrokes,
    getCanvasSize,
    syncCanvasResolution,
  } = useAirWritingController({
    initialColor: '#22d3ee',
    initialSize: 10,
    onCommittedStrokesChange: (strokes) => syncStrokesCallbackRef.current(strokes),
    onLocalCursorFrame: (payload) => syncCursorCallbackRef.current(payload),
  });

  const shareRoom = useShareRoom({
    getLocalStrokes,
    getCanvasAspect: getCanvasSize,
    localVideoStream,
    localMirrored: studio.mirrored,
  });

  useEffect(() => {
    syncStrokesCallbackRef.current = shareRoom.syncLocalStrokes;
    syncCursorCallbackRef.current = shareRoom.syncLocalCursor;
  }, [shareRoom.syncLocalCursor, shareRoom.syncLocalStrokes]);

  useEffect(() => {
    if (shareRoom.shareMode === 'codraw' && shareRoom.status === 'connected') {
      setRemoteOverlay(shareRoom.remoteCanvas.strokes, shareRoom.remoteCanvas.cursor);
    } else {
      setRemoteOverlay([], null);
    }
  }, [
    setRemoteOverlay,
    shareRoom.remoteCanvas,
    shareRoom.shareMode,
    shareRoom.status,
  ]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      syncCanvasResolution();
    });
    return () => cancelAnimationFrame(id);
  }, [isFullscreen, shareRoom.isShareOpen, shareMobileView, syncCanvasResolution]);

  const hand1Badge = getHandChannelBadge(cameraStatus, trackingUiStatus.hand1Mode);
  const hand2Badge = getHandChannelBadge(cameraStatus, trackingUiStatus.hand2Mode);
  const hideLocalStageOnMobile =
    shareRoom.isShareOpen && shareMobileView !== 'split';

  const fullscreenHostClasses = [
    'fullscreen-host',
    isFullscreen ? 'is-fullscreen' : '',
    isPseudoFullscreen ? 'is-pseudo-fullscreen' : '',
    shareRoom.isShareOpen ? 'is-share-active' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="app-shell">
      <a href="#studio-workspace" className="skip-link visually-hidden">
        Skip to studio controls
      </a>
      <header className="app-header">
        <h1 className="app-title">Air Writing</h1>
        {exportNotice && (
          <span className="export-toast" role="status" aria-live="polite">
            {exportNotice}
          </span>
        )}
      </header>

      <main id="studio-workspace" className="workspace" tabIndex={-1}>
        <Toolbar
          cameraStatus={cameraStatus}
          brush={brush}
          hasArtwork={hasArtwork}
          canRedo={canRedo}
          isShareOpen={shareRoom.isShareOpen}
          roomParticipantCount={shareRoom.participantCount}
          onToggleShare={() => shareRoom.setIsShareOpen((prev) => !prev)}
          onStartCamera={startCamera}
          onStopCamera={stopCamera}
          onBrushChange={setBrush}
          onUndo={undo}
          onRedo={redo}
          onClear={clearCanvas}
          onDownloadPng={downloadPng}
          onCopyPng={copyPng}
        />

        <div className={`stage-grid ${shareRoom.isShareOpen ? 'is-split' : ''}`}>
          <div className={fullscreenHostClasses} ref={fullscreenHostRef}>
            <div
              className={`split-workspace ${shareRoom.isShareOpen ? 'is-split' : ''}`}
            >
              <div className={`local-stage-pane ${hideLocalStageOnMobile ? 'is-mobile-hidden' : ''}`}>
                <PreviewStage
                  stageRef={stageRef}
                  videoRef={videoRef}
                  artworkCanvasRef={artworkCanvasRef}
                  cursorCanvasRef={cursorCanvasRef}
                  cameraStatus={cameraStatus}
                  cameraError={cameraError}
                  cameras={cameras}
                  selectedDeviceId={selectedDeviceId}
                  facingMode={facingMode}
                  mode={mode}
                  trackingUiStatus={trackingUiStatus}
                  studio={studio}
                  hasArtwork={hasArtwork}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                  onStartCamera={startCamera}
                  onSwitchCamera={switchCamera}
                  onFlipFacing={flipCameraFacing}
                  onModeChange={setMode}
                  onStudioChange={setStudio}
                  onSaveSnapshot={saveSnapshot}
                />
              </div>

              {shareRoom.isShareOpen && (
                <ShareRoomPanel
                  roomCode={shareRoom.roomCode}
                  joinCodeInput={shareRoom.joinCodeInput}
                  onJoinCodeChange={shareRoom.setJoinCodeInput}
                  role={shareRoom.role}
                  status={shareRoom.status}
                  statusMessage={shareRoom.statusMessage}
                  participantCount={shareRoom.participantCount}
                  localName={shareRoom.localName}
                  onLocalNameChange={shareRoom.setLocalName}
                  peerName={shareRoom.peerName}
                  shareMode={shareRoom.shareMode}
                  onShareModeChange={shareRoom.setShareMode}
                  qrDataUrl={shareRoom.qrDataUrl}
                  inviteUrl={shareRoom.inviteUrl}
                  remoteCanvas={shareRoom.remoteCanvas}
                  chatMessages={shareRoom.chatMessages}
                  unreadChatCount={shareRoom.unreadChatCount}
                  onClearUnreadChat={shareRoom.clearUnreadChat}
                  reactions={shareRoom.reactions}
                  faceEnabled={shareRoom.faceEnabled}
                  remoteFaceEnabled={shareRoom.remoteFaceEnabled}
                  remoteMirrored={shareRoom.remoteMirrored}
                  remoteHasVideoTrack={shareRoom.remoteHasVideoTrack}
                  micEnabled={shareRoom.micEnabled}
                  isMicMuted={shareRoom.isMicMuted}
                  isSpeakerMuted={shareRoom.isSpeakerMuted}
                  remoteMicEnabled={shareRoom.remoteMicEnabled}
                  micError={shareRoom.micError}
                  promptWord={shareRoom.promptWord}
                  timerRemainingSec={shareRoom.timerRemainingSec}
                  attachRemoteVideoEl={shareRoom.attachRemoteVideoEl}
                  onCreateRoom={shareRoom.createRoom}
                  onJoinRoom={shareRoom.joinRoom}
                  onLeaveRoom={shareRoom.leaveRoom}
                  onClosePanel={() => shareRoom.setIsShareOpen(false)}
                  onSendChat={shareRoom.sendChatMessage}
                  onShowDrawing={shareRoom.sendShowDrawing}
                  onSendReaction={shareRoom.sendReaction}
                  onToggleFaceShare={shareRoom.toggleFaceShare}
                  onToggleMic={shareRoom.toggleMic}
                  onToggleSpeakerMute={shareRoom.toggleSpeakerMute}
                  onCyclePrompt={shareRoom.cyclePrompt}
                  onStartTimer={shareRoom.startTimer}
                  mobileView={shareMobileView}
                  onMobileViewChange={setShareMobileView}
                />
              )}
            </div>

            {isFullscreen && (
              <FullscreenDock
                isOpen={isFullscreenOptionsOpen}
                onToggleOpen={setIsFullscreenOptionsOpen}
                isShareOpen={shareRoom.isShareOpen}
                roomParticipantCount={shareRoom.participantCount}
                onToggleShare={() => shareRoom.setIsShareOpen((prev) => !prev)}
                cameraStatus={cameraStatus}
                facingMode={facingMode}
                brush={brush}
                mode={mode}
                studio={studio}
                hasArtwork={hasArtwork}
                canRedo={canRedo}
                onStartCamera={startCamera}
                onStopCamera={stopCamera}
                onFlipFacing={flipCameraFacing}
                onBrushChange={setBrush}
                onModeChange={setMode}
                onStudioChange={setStudio}
                onUndo={undo}
                onRedo={redo}
                onClear={clearCanvas}
                onDownloadPng={downloadPng}
                onSaveSnapshot={saveSnapshot}
                onExitFullscreen={exitFullscreen}
              />
            )}
          </div>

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
                    <strong>{mode === 'shape' ? 'Perfect shapes' : 'Drawing'}</strong>
                    <span>
                      {mode === 'shape'
                        ? 'Trace a line, arrow, circle, square, triangle, diamond, pentagon, hexagon, or star'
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
