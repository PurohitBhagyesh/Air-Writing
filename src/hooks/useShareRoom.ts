import { useCallback, useEffect, useRef, useState } from 'react';
import {
  pickNextPrompt,
  sanitizeRoomCode,
  generateSixDigitCode,
} from '../collab/prompts';
import { buildRoomInviteUrl, generateRoomQrDataUrl } from '../collab/qr';
import {
  createRoomTransport,
  nextMessageId,
  type RoomTransportHandle,
} from '../collab/roomTransport';
import type {
  ChatMessage,
  FloatingReaction,
  RemoteCanvasState,
  RemoteCursorPayload,
  RoomRole,
  RoomStatus,
  RoomWireMessage,
  ShareMode,
} from '../collab/types';
import { renderSharePreviewDataUrl } from '../drawing/strokeEngine';
import type { Stroke } from '../tracking/types';

function makeClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 10);
  }
  return `u-${Math.random().toString(36).slice(2, 10)}`;
}

export interface UseShareRoomOptions {
  getLocalStrokes: () => Stroke[];
  getCanvasAspect: () => { width: number; height: number };
  localVideoStream: MediaStream | null;
  localMirrored: boolean;
}

export function useShareRoom({
  getLocalStrokes,
  getCanvasAspect,
  localVideoStream,
  localMirrored,
}: UseShareRoomOptions) {
  const clientIdRef = useRef<string>(makeClientId());
  const transportRef = useRef<RoomTransportHandle | null>(null);
  const localAudioStreamRef = useRef<MediaStream | null>(null);
  const remoteMediaElRef = useRef<HTMLVideoElement | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const lastCursorSentAtRef = useRef<number>(0);

  const [isShareOpen, setIsShareOpen] = useState(false);
  const [roomCode, setRoomCode] = useState<string>('');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [role, setRole] = useState<RoomRole | null>(null);
  const [status, setStatus] = useState<RoomStatus>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [localName, setLocalName] = useState<string>('You');
  const [peerName, setPeerName] = useState<string>('Friend');
  const [shareMode, setShareModeState] = useState<ShareMode>('split');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [inviteUrl, setInviteUrl] = useState<string>('');

  const [remoteCanvas, setRemoteCanvas] = useState<RemoteCanvasState>({
    strokes: [],
    cursor: null,
  });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  const [faceEnabled, setFaceEnabled] = useState(true);
  const [remoteFaceEnabled, setRemoteFaceEnabled] = useState(true);
  const [remoteMirrored, setRemoteMirrored] = useState(true);
  const [remoteHasVideoTrack, setRemoteHasVideoTrack] = useState(false);

  const [micEnabled, setMicEnabled] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [remoteMicEnabled, setRemoteMicEnabled] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const [promptWord, setPromptWord] = useState<string | null>(null);
  const [roundEndAtMs, setRoundEndAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const statusRef = useRef<RoomStatus>(status);
  const roleRef = useRef<RoomRole | null>(role);
  const shareModeRef = useRef<ShareMode>(shareMode);
  const localNameRef = useRef<string>(localName);
  const promptWordRef = useRef<string | null>(promptWord);
  const roundEndAtMsRef = useRef<number | null>(roundEndAtMs);
  const faceEnabledRef = useRef<boolean>(faceEnabled);
  const localMirroredRef = useRef<boolean>(localMirrored);
  const localVideoStreamRef = useRef<MediaStream | null>(localVideoStream);
  const micEnabledRef = useRef<boolean>(micEnabled);
  const isMicMutedRef = useRef<boolean>(isMicMuted);

  useEffect(() => {
    statusRef.current = status;
    roleRef.current = role;
    shareModeRef.current = shareMode;
    localNameRef.current = localName;
    promptWordRef.current = promptWord;
    roundEndAtMsRef.current = roundEndAtMs;
    faceEnabledRef.current = faceEnabled;
    localMirroredRef.current = localMirrored;
    localVideoStreamRef.current = localVideoStream;
    micEnabledRef.current = micEnabled;
    isMicMutedRef.current = isMicMuted;
  }, [
    status,
    role,
    shareMode,
    localName,
    promptWord,
    roundEndAtMs,
    faceEnabled,
    localMirrored,
    localVideoStream,
    micEnabled,
    isMicMuted,
  ]);

  const stopLocalMicStream = useCallback(() => {
    if (localAudioStreamRef.current) {
      for (const track of localAudioStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      localAudioStreamRef.current = null;
    }
    transportRef.current?.setLocalMediaStreams({
      audioStream: null,
      videoStream: faceEnabledRef.current ? localVideoStreamRef.current : null,
    });
    setMicEnabled(false);
    setIsMicMuted(false);
  }, []);

  const teardownRoom = useCallback(
    (nextStatus: RoomStatus = 'idle', nextMessage: string | null = null) => {
      if (transportRef.current) {
        transportRef.current.destroy();
        transportRef.current = null;
      }
      stopLocalMicStream();
      remoteStreamRef.current = null;
      setRemoteHasVideoTrack(false);
      if (remoteMediaElRef.current) {
        remoteMediaElRef.current.srcObject = null;
      }
      setRoomCode('');
      setRole(null);
      setStatus(nextStatus);
      setStatusMessage(nextMessage);
      setPeerName('Friend');
      setRemoteMicEnabled(false);
      setRemoteFaceEnabled(true);
      setRemoteMirrored(true);
      setRemoteCanvas({ strokes: [], cursor: null });
      setChatMessages([]);
      setUnreadChatCount(0);
      setPromptWord(null);
      setRoundEndAtMs(null);
      setQrDataUrl('');
      setInviteUrl('');
    },
    [stopLocalMicStream]
  );

  const pushReaction = useCallback((id: string, emoji: string, fromSelf: boolean) => {
    const entry: FloatingReaction = {
      id,
      emoji,
      fromSelf,
      createdAtMs: Date.now(),
    };
    setReactions((prev) => [...prev.slice(-10), entry]);
    setTimeout(() => {
      setReactions((prev) => prev.filter((item) => item.id !== id));
    }, 2200);
  }, []);

  const attachRemoteVideoEl = useCallback(
    (el: HTMLVideoElement | null) => {
      remoteMediaElRef.current = el;
      if (el) {
        el.muted = isSpeakerMuted;
        if (remoteStreamRef.current && el.srcObject !== remoteStreamRef.current) {
          el.srcObject = remoteStreamRef.current;
          void el.play().catch(() => {
            // Autoplay might wait for next user click on strict browsers
          });
        }
      }
    },
    [isSpeakerMuted]
  );

  useEffect(() => {
    if (remoteMediaElRef.current) {
      remoteMediaElRef.current.muted = isSpeakerMuted;
    }
  }, [isSpeakerMuted]);

  // Keep WebRTC MediaStreams & peer media-state synced whenever camera/face/mic/mirror changes
  useEffect(() => {
    if (!transportRef.current || (status !== 'waiting' && status !== 'connected')) {
      return;
    }
    const activeAudio = micEnabled && !isMicMuted ? localAudioStreamRef.current : null;
    const activeVideo = faceEnabled ? localVideoStream : null;
    transportRef.current.setLocalMediaStreams({
      audioStream: activeAudio,
      videoStream: activeVideo,
    });
    if (status === 'connected') {
      transportRef.current.send({
        type: 'media-state',
        msgId: nextMessageId(clientIdRef.current),
        senderId: clientIdRef.current,
        faceEnabled: Boolean(faceEnabled && localVideoStream),
        micEnabled: Boolean(micEnabled && !isMicMuted),
        mirrored: localMirrored,
      });
    }
  }, [faceEnabled, isMicMuted, localMirrored, localVideoStream, micEnabled, status]);

  const startRoomSession = useCallback(
    (code: string, sessionRole: RoomRole) => {
      teardownRoom(sessionRole === 'host' ? 'waiting' : 'joining', null);

      const url = buildRoomInviteUrl(code);
      setInviteUrl(url);
      void generateRoomQrDataUrl(url)
        .then((dataUrl) => setQrDataUrl(dataUrl))
        .catch(() => setQrDataUrl(''));

      setRoomCode(code);
      setRole(sessionRole);
      setIsShareOpen(true);
      setStatus(sessionRole === 'host' ? 'waiting' : 'joining');
      setStatusMessage(
        sessionRole === 'host'
          ? 'Waiting for 1 friend (max 2 people)...'
          : `Joining room ${code}...`
      );

      const handle = createRoomTransport({
        roomCode: code,
        role: sessionRole,
        clientId: clientIdRef.current,
        senderName: localNameRef.current.trim() || (sessionRole === 'host' ? 'Host' : 'Friend'),
        callbacks: {
          onStatusChange: (evt) => {
            setStatus(evt.status);
            if (evt.status === 'waiting') {
              setStatusMessage('Waiting for 1 friend (max 2 people)...');
              setRemoteMicEnabled(false);
              setRemoteHasVideoTrack(false);
              setRemoteCanvas({ strokes: [], cursor: null });
            } else if (evt.status === 'connected') {
              setStatusMessage(null);
            } else if (evt.status === 'full') {
              setStatusMessage(evt.reason ?? 'Room is full (2/2 people maximum).');
              if (transportRef.current) {
                transportRef.current.destroy();
                transportRef.current = null;
              }
            } else if (evt.status === 'error') {
              setStatusMessage(evt.reason ?? 'Disconnected from room.');
            }
          },
          onRemoteMediaStream: (stream) => {
            remoteStreamRef.current = stream;
            setRemoteHasVideoTrack(Boolean(stream && stream.getVideoTracks().length > 0));
            if (remoteMediaElRef.current) {
              remoteMediaElRef.current.srcObject = stream;
              if (stream) {
                void remoteMediaElRef.current.play().catch(() => {});
              }
            }
          },
          onMessage: (msg: RoomWireMessage) => {
            switch (msg.type) {
              case 'hello': {
                setPeerName(msg.senderName || 'Friend');
                // Host welcomes guest with full current state
                const welcomeMsg: RoomWireMessage = {
                  type: 'welcome',
                  msgId: nextMessageId(clientIdRef.current),
                  senderId: clientIdRef.current,
                  senderName: localNameRef.current.trim() || 'Host',
                  targetPeerId: msg.senderId,
                  strokes: getLocalStrokes(),
                  shareMode: shareModeRef.current,
                  promptWord: promptWordRef.current,
                  roundEndAtMs: roundEndAtMsRef.current,
                  faceEnabled: Boolean(faceEnabledRef.current && localVideoStreamRef.current),
                  micEnabled: Boolean(micEnabledRef.current && !isMicMutedRef.current),
                  mirrored: localMirroredRef.current,
                };
                handle.send(welcomeMsg);
                break;
              }
              case 'welcome': {
                setPeerName(msg.senderName || 'Host');
                setShareModeState(msg.shareMode);
                setPromptWord(msg.promptWord);
                setRoundEndAtMs(msg.roundEndAtMs);
                setRemoteFaceEnabled(msg.faceEnabled);
                setRemoteMicEnabled(msg.micEnabled);
                setRemoteMirrored(msg.mirrored);
                setRemoteCanvas((prev) => ({ ...prev, strokes: msg.strokes }));
                // Guest shares own media-state & pre-existing strokes
                handle.send({
                  type: 'media-state',
                  msgId: nextMessageId(clientIdRef.current),
                  senderId: clientIdRef.current,
                  faceEnabled: Boolean(faceEnabledRef.current && localVideoStreamRef.current),
                  micEnabled: Boolean(micEnabledRef.current && !isMicMutedRef.current),
                  mirrored: localMirroredRef.current,
                });
                const myStrokes = getLocalStrokes();
                if (myStrokes.length > 0) {
                  handle.send({
                    type: 'sync-strokes',
                    msgId: nextMessageId(clientIdRef.current),
                    senderId: clientIdRef.current,
                    strokes: myStrokes,
                  });
                }
                break;
              }
              case 'sync-strokes':
                setRemoteCanvas((prev) => ({ ...prev, strokes: msg.strokes }));
                break;
              case 'cursor':
                setRemoteCanvas((prev) => ({ ...prev, cursor: msg.payload }));
                break;
              case 'chat': {
                const incoming: ChatMessage = {
                  ...msg.message,
                  isSelf: false,
                };
                setChatMessages((prev) => [...prev.slice(-79), incoming]);
                setUnreadChatCount((n) => n + 1);
                break;
              }
              case 'reaction':
                pushReaction(msg.id, msg.emoji, false);
                break;
              case 'mic-state':
                setRemoteMicEnabled(msg.micEnabled);
                break;
              case 'media-state':
                setRemoteFaceEnabled(msg.faceEnabled);
                setRemoteMicEnabled(msg.micEnabled);
                setRemoteMirrored(msg.mirrored);
                break;
              case 'share-mode':
                setShareModeState(msg.shareMode);
                break;
              case 'prompt':
                setPromptWord(msg.promptWord);
                break;
              case 'timer':
                setRoundEndAtMs(msg.roundEndAtMs);
                break;
              default:
                break;
            }
          },
        },
      });

      transportRef.current = handle;
    },
    [getLocalStrokes, pushReaction, teardownRoom]
  );

  const createRoom = useCallback(() => {
    const code = generateSixDigitCode();
    startRoomSession(code, 'host');
    return code;
  }, [startRoomSession]);

  const joinRoom = useCallback(
    (rawCode?: string) => {
      const clean = sanitizeRoomCode(rawCode ?? joinCodeInput);
      if (clean.length !== 6) {
        setStatus('error');
        setStatusMessage('Enter a valid 6-digit room code.');
        return;
      }
      setJoinCodeInput(clean);
      startRoomSession(clean, 'guest');
    },
    [joinCodeInput, startRoomSession]
  );

  const leaveRoom = useCallback(() => {
    teardownRoom('idle', null);
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('room');
        window.history.replaceState({}, '', cleanUrl.toString());
      } catch {
        // ignore
      }
    }
  }, [teardownRoom]);

  const syncLocalStrokes = useCallback((strokes: Stroke[]) => {
    if (!transportRef.current || statusRef.current !== 'connected') return;
    transportRef.current.send({
      type: 'sync-strokes',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      strokes,
    });
  }, []);

  const syncLocalCursor = useCallback((payload: RemoteCursorPayload) => {
    if (!transportRef.current || statusRef.current !== 'connected') return;
    const now = performance.now();
    if (now - lastCursorSentAtRef.current < 32 && payload.handDetected) {
      return;
    }
    lastCursorSentAtRef.current = now;
    transportRef.current.send({
      type: 'cursor',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      payload,
    });
  }, []);

  const setShareMode = useCallback((next: ShareMode) => {
    setShareModeState(next);
    if (transportRef.current && statusRef.current === 'connected') {
      transportRef.current.send({
        type: 'share-mode',
        msgId: nextMessageId(clientIdRef.current),
        senderId: clientIdRef.current,
        shareMode: next,
      });
    }
  }, []);

  const sendChatMessage = useCallback((rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const sender = localNameRef.current.trim() || (roleRef.current === 'host' ? 'Host' : 'You');
    const baseMsg: Omit<ChatMessage, 'isSelf'> = {
      id: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      senderName: sender,
      timestampMs: Date.now(),
      text: trimmed,
    };
    setChatMessages((prev) => [...prev.slice(-79), { ...baseMsg, isSelf: true }]);
    transportRef.current?.send({
      type: 'chat',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      message: baseMsg,
    });
  }, []);

  const sendShowDrawing = useCallback(() => {
    const strokes = getLocalStrokes();
    const { width, height } = getCanvasAspect();
    const imageDataUrl = renderSharePreviewDataUrl(strokes, width, height);
    const sender = localNameRef.current.trim() || (roleRef.current === 'host' ? 'Host' : 'You');
    const baseMsg: Omit<ChatMessage, 'isSelf'> = {
      id: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      senderName: sender,
      timestampMs: Date.now(),
      text: strokes.length > 0 ? 'Shared current drawing' : 'Shared canvas board',
      imageDataUrl,
    };
    setChatMessages((prev) => [...prev.slice(-79), { ...baseMsg, isSelf: true }]);
    transportRef.current?.send({
      type: 'chat',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      message: baseMsg,
    });
  }, [getCanvasAspect, getLocalStrokes]);

  const sendReaction = useCallback(
    (emoji: string) => {
      const id = nextMessageId(clientIdRef.current);
      pushReaction(id, emoji, true);
      transportRef.current?.send({
        type: 'reaction',
        msgId: nextMessageId(clientIdRef.current),
        senderId: clientIdRef.current,
        id,
        emoji,
      });
    },
    [pushReaction]
  );

  const toggleMic = useCallback(async () => {
    setMicError(null);
    if (!micEnabledRef.current) {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setMicError('Microphone is unavailable in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        localAudioStreamRef.current = stream;
        transportRef.current?.setLocalMediaStreams({
          audioStream: stream,
          videoStream: faceEnabledRef.current ? localVideoStreamRef.current : null,
        });
        setMicEnabled(true);
        setIsMicMuted(false);
        transportRef.current?.send({
          type: 'mic-state',
          msgId: nextMessageId(clientIdRef.current),
          senderId: clientIdRef.current,
          micEnabled: true,
        });
      } catch {
        setMicError('Microphone access was blocked or unavailable.');
      }
      return;
    }

    const nextMuted = !isMicMutedRef.current;
    if (localAudioStreamRef.current) {
      for (const track of localAudioStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    setIsMicMuted(nextMuted);
    transportRef.current?.send({
      type: 'mic-state',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      micEnabled: !nextMuted,
    });
  }, []);

  const toggleFaceShare = useCallback(() => {
    setFaceEnabled((prev) => !prev);
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setIsSpeakerMuted((prev) => !prev);
  }, []);

  const cyclePrompt = useCallback(() => {
    const next = pickNextPrompt(promptWordRef.current);
    setPromptWord(next);
    transportRef.current?.send({
      type: 'prompt',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      promptWord: next,
    });
  }, []);

  const clearPrompt = useCallback(() => {
    setPromptWord(null);
    transportRef.current?.send({
      type: 'prompt',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      promptWord: null,
    });
  }, []);

  const startTimer = useCallback((durationSec: number | null) => {
    const now = Date.now();
    const nextEnd = durationSec ? now + durationSec * 1000 : null;
    setNowMs(now);
    setRoundEndAtMs(nextEnd);
    transportRef.current?.send({
      type: 'timer',
      msgId: nextMessageId(clientIdRef.current),
      senderId: clientIdRef.current,
      roundEndAtMs: nextEnd,
    });
  }, []);

  // Countdown tick for shared drawing timer
  useEffect(() => {
    if (!roundEndAtMs) {
      return;
    }
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [roundEndAtMs]);

  const timerRemainingSec =
    roundEndAtMs !== null ? Math.max(0, Math.ceil((roundEndAtMs - nowMs) / 1000)) : null;

  // Auto-open & join room when landing with ?room=XXXXXX from a QR scan
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const param = new URLSearchParams(window.location.search).get('room');
    const clean = param ? sanitizeRoomCode(param) : '';
    if (clean.length === 6) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) {
          setIsShareOpen(true);
          setJoinCodeInput(clean);
          startRoomSession(clean, 'guest');
        }
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      transportRef.current?.destroy();
      stopLocalMicStream();
    };
  }, [stopLocalMicStream]);

  const participantCount = status === 'connected' ? 2 : role ? 1 : 0;

  return {
    isShareOpen,
    setIsShareOpen,
    roomCode,
    joinCodeInput,
    setJoinCodeInput,
    role,
    status,
    statusMessage,
    participantCount,
    localName,
    setLocalName,
    peerName,
    shareMode,
    setShareMode,
    qrDataUrl,
    inviteUrl,
    remoteCanvas,
    chatMessages,
    unreadChatCount,
    clearUnreadChat: useCallback(() => setUnreadChatCount(0), []),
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
    createRoom,
    joinRoom,
    leaveRoom,
    syncLocalStrokes,
    syncLocalCursor,
    sendChatMessage,
    sendShowDrawing,
    sendReaction,
    toggleFaceShare,
    toggleMic,
    toggleSpeakerMute,
    cyclePrompt,
    clearPrompt,
    startTimer,
  };
}
