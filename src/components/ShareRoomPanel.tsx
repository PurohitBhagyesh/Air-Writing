import {
  Check,
  Clock,
  Copy,
  Image as ImageIcon,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  QrCode,
  Send,
  Share2,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FUN_REACTION_EMOJIS, sanitizeRoomCode } from '../collab/prompts';
import type {
  ChatMessage,
  FloatingReaction,
  RemoteCanvasState,
  RoomRole,
  RoomStatus,
  ShareMode,
} from '../collab/types';
import { renderStrokesToCanvas, scaleBrushSize } from '../drawing/strokeEngine';

export interface ShareRoomPanelProps {
  roomCode: string;
  joinCodeInput: string;
  onJoinCodeChange: (next: string) => void;
  role: RoomRole | null;
  status: RoomStatus;
  statusMessage: string | null;
  participantCount: number;
  localName: string;
  onLocalNameChange: (next: string) => void;
  peerName: string;
  shareMode: ShareMode;
  onShareModeChange: (next: ShareMode) => void;
  qrDataUrl: string;
  inviteUrl: string;
  remoteCanvas: RemoteCanvasState;
  chatMessages: ChatMessage[];
  unreadChatCount: number;
  onClearUnreadChat: () => void;
  reactions: FloatingReaction[];
  faceEnabled: boolean;
  remoteFaceEnabled: boolean;
  remoteMirrored: boolean;
  remoteHasVideoTrack: boolean;
  micEnabled: boolean;
  isMicMuted: boolean;
  isSpeakerMuted: boolean;
  remoteMicEnabled: boolean;
  micError: string | null;
  promptWord: string | null;
  timerRemainingSec: number | null;
  attachRemoteVideoEl: (el: HTMLVideoElement | null) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code?: string) => void;
  onLeaveRoom: () => void;
  onClosePanel: () => void;
  onSendChat: (text: string) => void;
  onShowDrawing: () => void;
  onSendReaction: (emoji: string) => void;
  onToggleFaceShare: () => void;
  onToggleMic: () => void;
  onToggleSpeakerMute: () => void;
  onCyclePrompt: () => void;
  onStartTimer: (seconds: number | null) => void;
  mobileView: 'split' | 'board' | 'chat';
  onMobileViewChange: (next: 'split' | 'board' | 'chat') => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ShareRoomPanel({
  roomCode,
  joinCodeInput,
  onJoinCodeChange,
  role,
  status,
  statusMessage,
  participantCount,
  localName,
  onLocalNameChange,
  peerName,
  shareMode,
  onShareModeChange,
  qrDataUrl,
  inviteUrl,
  remoteCanvas,
  chatMessages,
  unreadChatCount,
  onClearUnreadChat,
  reactions,
  faceEnabled,
  remoteFaceEnabled,
  remoteMirrored,
  remoteHasVideoTrack,
  micEnabled,
  isMicMuted,
  isSpeakerMuted,
  remoteMicEnabled,
  micError,
  promptWord,
  timerRemainingSec,
  attachRemoteVideoEl,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onClosePanel,
  onSendChat,
  onShowDrawing,
  onSendReaction,
  onToggleFaceShare,
  onToggleMic,
  onToggleSpeakerMute,
  onCyclePrompt,
  onStartTimer,
  mobileView,
  onMobileViewChange,
}: ShareRoomPanelProps) {
  const [chatInput, setChatInput] = useState('');
  const [inviteOverride, setInviteOverride] = useState<{
    status: RoomStatus;
    open: boolean;
  } | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<'code' | 'link' | null>(null);

  const friendWrapRef = useRef<HTMLDivElement | null>(null);
  const friendCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const inRoom = status === 'waiting' || status === 'joining' || status === 'connected';
  const isConnected = status === 'connected';
  const showInviteCard =
    inviteOverride && inviteOverride.status === status
      ? inviteOverride.open
      : status === 'waiting';

  // Clear unread counter when looking at chat
  useEffect(() => {
    if (unreadChatCount > 0 && mobileView === 'chat') {
      onClearUnreadChat();
    }
  }, [mobileView, onClearUnreadChat, unreadChatCount]);

  // Auto-scroll chat list on new message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chatMessages.length]);

  // Paint friend's live strokes + cursor into FriendBoard canvas
  useEffect(() => {
    const wrap = friendWrapRef.current;
    const canvas = friendCanvasRef.current;
    if (!wrap || !canvas) return;

    const paint = () => {
      const rect = wrap.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderStrokesToCanvas(
        ctx,
        remoteCanvas.strokes,
        remoteCanvas.cursor?.activeStroke ?? null,
        width,
        height
      );

      const cursor = remoteCanvas.cursor;
      if (cursor?.handDetected && cursor.cursor) {
        const cx = cursor.cursor.x * width;
        const cy = cursor.cursor.y * height;
        const nibR = Math.max(4, scaleBrushSize(cursor.size || 10, width, height) / 2);

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, cursor.isPinching ? nibR : nibR + 5, 0, Math.PI * 2);
        if (cursor.isPinching) {
          ctx.fillStyle = cursor.color || '#22d3ee';
          ctx.fill();
          ctx.strokeStyle = '#eef4ec';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(238, 244, 236, 0.9)';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(2.5, nibR * 0.55), 0, Math.PI * 2);
          ctx.fillStyle = cursor.color || '#22d3ee';
          ctx.fill();
        }
        ctx.restore();
      }
    };

    paint();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => paint());
      observer.observe(wrap);
      return () => observer.disconnect();
    }
    return undefined;
  }, [remoteCanvas, mobileView, inRoom, showInviteCard]);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedNotice('code');
      setTimeout(() => setCopiedNotice(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleShareInvite = async () => {
    if (!inviteUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join my Air Writing room',
          text: `Draw together in Air Writing! Room code: ${roomCode}`,
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or share unavailable; fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedNotice('link');
      setTimeout(() => setCopiedNotice(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmitChat = (event: React.FormEvent) => {
    event.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  const micActive = micEnabled && !isMicMuted;
  const remoteFaceVisible = isConnected && remoteFaceEnabled && remoteHasVideoTrack;

  return (
    <aside
      className="share-panel"
      aria-label="Share Canvas room, voice, and chat"
      data-testid="share-room-panel"
    >

      <header className="share-panel-header">
        <div className="share-header-left">
          <Users size={16} strokeWidth={1.5} aria-hidden="true" />
          <h2 className="share-panel-title">Share Canvas</h2>
          {inRoom && (
            <span
              className={`share-capacity-pill ${isConnected ? 'is-full' : ''}`}
              data-testid="room-capacity-badge"
            >
              {participantCount}/2 {isConnected ? 'Live' : 'Open'}
            </span>
          )}
        </div>

        <div className="share-header-actions">
          {inRoom && (
            <>
              <button
                type="button"
                className="btn btn-chip btn-sm"
                aria-pressed={showInviteCard}
                onClick={() => setInviteOverride({ status, open: !showInviteCard })}
                title="Show QR & 6-digit invite code"
              >
                <QrCode size={14} strokeWidth={1.5} aria-hidden="true" />
                QR
              </button>
              <button
                type="button"
                className="btn btn-chip btn-sm"
                onClick={onLeaveRoom}
                aria-label="Leave room"
              >
                <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                Leave
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-chip btn-sm"
            onClick={onClosePanel}
            aria-label="Close Share Canvas panel"
          >
            <X size={14} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </header>

      {!inRoom && (
        <div className="share-lobby">
          <div className="share-name-row">
            <label htmlFor="share-display-name" className="control-label">
              Your name
            </label>
            <input
              id="share-display-name"
              type="text"
              maxLength={20}
              className="share-input"
              placeholder="You"
              value={localName}
              onChange={(e) => onLocalNameChange(e.target.value)}
            />
          </div>

          <div className="share-lobby-grid">
            <div className="share-lobby-card">
              <h3 className="share-card-heading">Create a 2-Person Room</h3>
              <p className="share-card-copy">
                Get a 6-digit code & scannable QR code to draw and talk with 1 friend on phone or desktop.
              </p>
              <button
                type="button"
                className="btn btn-primary share-full-btn"
                onClick={onCreateRoom}
                data-testid="create-room-btn"
              >
                <Share2 size={16} strokeWidth={1.5} aria-hidden="true" />
                Create Room (Max 2)
              </button>
            </div>

            <form
              className="share-lobby-card"
              onSubmit={(e) => {
                e.preventDefault();
                onJoinRoom();
              }}
            >
              <h3 className="share-card-heading">Join with 6-Digit Code</h3>
              <p className="share-card-copy">
                Enter your friend&apos;s code to split screens, chat, and talk together.
              </p>
              <div className="share-join-row">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  aria-label="6-digit room code"
                  placeholder="000000"
                  className="share-code-input"
                  data-testid="join-code-input"
                  value={joinCodeInput}
                  onChange={(e) => onJoinCodeChange(sanitizeRoomCode(e.target.value))}
                />
                <button
                  type="submit"
                  className="btn btn-accent"
                  disabled={joinCodeInput.length !== 6}
                  data-testid="join-room-btn"
                >
                  Join
                </button>
              </div>
            </form>
          </div>

          {statusMessage && (
            <div
              className={`share-alert ${status === 'full' || status === 'error' ? 'is-error' : ''}`}
              role="alert"
            >
              {statusMessage}
            </div>
          )}
        </div>
      )}

      {inRoom && (
        <div className="share-active-shell">
          {showInviteCard && (
            <div className="share-invite-card" data-testid="room-invite-card">
              <div className="share-qr-box">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for room ${roomCode}`}
                    className="share-qr-img"
                  />
                ) : (
                  <div className="share-qr-placeholder">QR</div>
                )}
              </div>
              <div className="share-invite-meta">
                <span className="share-invite-kicker">
                  {role === 'host' ? 'Share with 1 friend (max 2)' : 'Connected room'}
                </span>
                <div className="share-code-banner" data-testid="room-code-display">
                  {roomCode}
                </div>
                <div className="share-invite-btns">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyCode}
                  >
                    {copiedNotice === 'code' ? (
                      <Check size={14} strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Copy size={14} strokeWidth={1.5} aria-hidden="true" />
                    )}
                    {copiedNotice === 'code' ? 'Copied' : 'Copy Code'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleShareInvite}
                  >
                    {copiedNotice === 'link' ? (
                      <Check size={14} strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Share2 size={14} strokeWidth={1.5} aria-hidden="true" />
                    )}
                    {copiedNotice === 'link' ? 'Link Copied' : 'Share Link'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Video Face, Voice, Audio Mute & Split/Co-Draw Controls */}
          <div className="share-controls-strip">
            <div className="share-voice-group">
              <button
                type="button"
                className={`btn btn-sm ${faceEnabled ? 'btn-primary' : 'btn-secondary'}`}
                aria-pressed={faceEnabled}
                onClick={onToggleFaceShare}
                data-testid="room-face-btn"
                title={faceEnabled ? 'Hide your camera face from friend' : 'Show your face camera to friend'}
              >
                {faceEnabled ? (
                  <Video size={15} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <VideoOff size={15} strokeWidth={1.5} aria-hidden="true" />
                )}
                {faceEnabled ? 'Face On' : 'Face Off'}
              </button>

              <button
                type="button"
                className={`btn btn-sm ${micActive ? 'btn-primary' : 'btn-secondary'}`}
                aria-pressed={micActive}
                onClick={() => void onToggleMic()}
                data-testid="room-mic-btn"
              >
                {micActive ? (
                  <Mic size={15} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <MicOff size={15} strokeWidth={1.5} aria-hidden="true" />
                )}
                {!micEnabled ? 'Mic On' : isMicMuted ? 'Unmute Mic' : 'Mute Mic'}
              </button>

              <button
                type="button"
                className={`btn btn-sm ${isSpeakerMuted ? 'btn-danger' : 'btn-secondary'}`}
                aria-pressed={isSpeakerMuted}
                onClick={onToggleSpeakerMute}
                data-testid="room-speaker-btn"
                title={isSpeakerMuted ? 'Unmute friend audio' : 'Mute incoming audio'}
              >
                {isSpeakerMuted ? (
                  <VolumeX size={15} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Volume2 size={15} strokeWidth={1.5} aria-hidden="true" />
                )}
                {isSpeakerMuted ? 'Audio Muted' : 'Audio On'}
              </button>
            </div>

            <div className="mode-switch" role="group" aria-label="Canvas sharing mode">
              <button
                type="button"
                className={`btn btn-chip btn-sm ${shareMode === 'split' ? 'is-active' : ''}`}
                aria-pressed={shareMode === 'split'}
                onClick={() => onShareModeChange('split')}
              >
                Split
              </button>
              <button
                type="button"
                className={`btn btn-chip btn-sm ${shareMode === 'codraw' ? 'is-active' : ''}`}
                aria-pressed={shareMode === 'codraw'}
                onClick={() => onShareModeChange('codraw')}
              >
                Co-Draw
              </button>
            </div>
          </div>

          {micError && (
            <div className="share-alert is-error" role="status">
              {micError}
            </div>
          )}

          {/* Mobile Tab Switcher for phone viewports */}
          <div className="share-mobile-tabs" role="tablist" aria-label="Share studio views">
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'split'}
              className={`btn btn-chip btn-sm ${mobileView === 'split' ? 'is-active' : ''}`}
              onClick={() => onMobileViewChange('split')}
            >
              Split View
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'board'}
              className={`btn btn-chip btn-sm ${mobileView === 'board' ? 'is-active' : ''}`}
              onClick={() => onMobileViewChange('board')}
            >
              Friend Canvas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'chat'}
              className={`btn btn-chip btn-sm ${mobileView === 'chat' ? 'is-active' : ''}`}
              onClick={() => {
                onClearUnreadChat();
                onMobileViewChange('chat');
              }}
            >
              <MessageSquare size={14} strokeWidth={1.5} aria-hidden="true" />
              Chat {unreadChatCount > 0 ? `(${unreadChatCount})` : ''}
            </button>
          </div>

          {/* Friend's Live Drawing Board */}
          <div
            className={`friend-board-section ${mobileView === 'chat' ? 'is-mobile-hidden' : ''}`}
          >
            <div className="friend-stage" ref={friendWrapRef}>
              <video
                ref={attachRemoteVideoEl}
                className={`friend-video ${remoteMirrored ? 'is-mirrored' : ''} ${
                  remoteFaceVisible ? 'is-visible' : ''
                }`}
                autoPlay
                playsInline
                muted={isSpeakerMuted}
              />
              <canvas
                ref={friendCanvasRef}
                className="friend-canvas"
                aria-label={`${peerName}'s live drawing board`}
              />

              <div className="friend-hud-top">
                <span className="friend-name-pill">
                  <span className={`friend-dot ${isConnected ? 'is-online' : ''}`} />
                  {isConnected ? `${peerName}'s Board` : 'Waiting for friend...'}
                  {isConnected && remoteFaceEnabled && (
                    <Video size={12} strokeWidth={1.8} aria-label="Friend face video active" />
                  )}
                  {isConnected && remoteMicEnabled && (
                    <Mic size={12} strokeWidth={1.8} aria-label="Friend mic active" />
                  )}
                </span>

                {(promptWord || timerRemainingSec !== null) && (
                  <span className="friend-game-pill">
                    {promptWord && <strong>Draw: {promptWord}</strong>}
                    {timerRemainingSec !== null && (
                      <span className="friend-timer">{formatTimer(timerRemainingSec)}</span>
                    )}
                  </span>
                )}
              </div>

              {!isConnected && (
                <div className="friend-waiting-note">
                  {statusMessage ?? 'Share the QR or 6-digit code above to start drawing together.'}
                </div>
              )}

              {/* Floating Reactions */}
              <div className="reaction-layer" aria-hidden="true">
                {reactions.map((r) => (
                  <span key={r.id} className="floating-reaction">
                    {r.emoji}
                  </span>
                ))}
              </div>
            </div>

            {/* Fun Bar: Show Drawing + Reactions + Prompt + Timer */}
            <div className="share-fun-bar">
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={onShowDrawing}
                data-testid="show-drawing-btn"
              >
                <ImageIcon size={14} strokeWidth={1.5} aria-hidden="true" />
                Show Drawing
              </button>

              <div className="reaction-picker" role="group" aria-label="Send reaction">
                {FUN_REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="reaction-btn"
                    onClick={() => onSendReaction(emoji)}
                    aria-label={`Send ${emoji} reaction`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div className="share-game-tools">
                <button
                  type="button"
                  className="btn btn-chip btn-sm"
                  onClick={onCyclePrompt}
                  title="Pick a random drawing prompt for you & your friend"
                >
                  <Sparkles size={14} strokeWidth={1.5} aria-hidden="true" />
                  Prompt
                </button>
                <button
                  type="button"
                  className={`btn btn-chip btn-sm ${timerRemainingSec !== null ? 'is-active' : ''}`}
                  onClick={() => onStartTimer(timerRemainingSec !== null ? null : 60)}
                  title="Toggle 60s drawing challenge timer"
                >
                  <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
                  {timerRemainingSec !== null ? formatTimer(timerRemainingSec) : '60s'}
                </button>
              </div>
            </div>
          </div>

          {/* Live Text & Show-Drawing Chat */}
          <div
            className={`share-chat-box ${mobileView === 'board' ? 'is-mobile-hidden' : ''}`}
          >
            <div className="share-chat-messages" data-testid="room-chat-messages">
              {chatMessages.length === 0 ? (
                <p className="share-chat-empty">
                  Say hello, drop a drawing prompt, or tap <strong>Show Drawing</strong> to share your canvas in chat.
                </p>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`chat-bubble ${msg.isSelf ? 'is-self' : 'is-peer'}`}
                  >
                    <div className="chat-meta">
                      <span>{msg.isSelf ? 'You' : msg.senderName}</span>
                    </div>
                    {msg.text && <p className="chat-text">{msg.text}</p>}
                    {msg.imageDataUrl && (
                      <img
                        src={msg.imageDataUrl}
                        alt={`Drawing shared by ${msg.senderName}`}
                        className="chat-drawing-img"
                      />
                    )}
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <form className="share-chat-form" onSubmit={handleSubmitChat}>
              <input
                type="text"
                className="share-chat-input"
                placeholder="Chat or guess drawing..."
                aria-label="Chat message"
                maxLength={240}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                data-testid="room-chat-input"
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                aria-label="Send message"
                data-testid="room-chat-send"
              >
                <Send size={14} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
