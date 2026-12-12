import type { DataConnection, MediaConnection, Peer as PeerType } from 'peerjs';
import type { RoomRole, RoomWireMessage } from './types';

export interface RoomTransportCallbacks {
  onMessage: (message: RoomWireMessage) => void;
  onStatusChange: (event: {
    status: 'waiting' | 'connected' | 'full' | 'error';
    reason?: string;
  }) => void;
  onRemoteMediaStream: (stream: MediaStream | null) => void;
}

export interface RoomTransportConfig {
  roomCode: string;
  role: RoomRole;
  clientId: string;
  senderName: string;
  callbacks: RoomTransportCallbacks;
}

export interface RoomTransportHandle {
  send: (message: RoomWireMessage) => void;
  setLocalMediaStreams: (streams: {
    audioStream: MediaStream | null;
    videoStream: MediaStream | null;
  }) => void;
  destroy: () => void;
}

const PEER_HOST_PREFIX = 'aw-room-v1-';

function makeMsgId(clientId: string): string {
  return `${clientId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function nextMessageId(clientId: string): string {
  return makeMsgId(clientId);
}

/**
 * Dual-path 2-person room transport:
 * 1) Same-origin BroadcastChannel for instant local/multi-tab sync & offline E2E tests
 * 2) WebRTC PeerJS DataConnection + MediaConnection for real cross-device phones & desktops
 */
export function createRoomTransport(config: RoomTransportConfig): RoomTransportHandle {
  const { roomCode, role, clientId, senderName, callbacks } = config;
  let destroyed = false;

  let occupiedPeerId: string | null = null;
  let occupiedPeerJsId: string | null = null;
  let peerConn: DataConnection | null = null;
  let mediaCall: MediaConnection | null = null;
  let clonedOutgoingStream: MediaStream | null = null;
  let audioStreamRef: MediaStream | null = null;
  let videoStreamRef: MediaStream | null = null;
  let peerInstance: PeerType | null = null;

  const stopClonedOutgoingStream = () => {
    if (clonedOutgoingStream) {
      for (const track of clonedOutgoingStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      clonedOutgoingStream = null;
    }
  };

  const buildOutgoingStream = (): MediaStream | null => {
    stopClonedOutgoingStream();
    if (typeof MediaStream === 'undefined') {
      return null;
    }
    const tracks: MediaStreamTrack[] = [];
    if (audioStreamRef) {
      for (const track of audioStreamRef.getAudioTracks()) {
        tracks.push(track.clone());
      }
    }
    if (videoStreamRef) {
      for (const track of videoStreamRef.getVideoTracks()) {
        tracks.push(track.clone());
      }
    }
    if (tracks.length === 0) {
      return null;
    }
    clonedOutgoingStream = new MediaStream(tracks);
    return clonedOutgoingStream;
  };

  const seenMsgIds = new Set<string>();
  const trackMsgId = (msgId: string): boolean => {
    if (seenMsgIds.has(msgId)) return false;
    seenMsgIds.add(msgId);
    if (seenMsgIds.size > 400) {
      const oldest = seenMsgIds.values().next().value;
      if (oldest) seenMsgIds.delete(oldest);
    }
    return true;
  };

  const broadcast: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`air-writing-room-${roomCode}`)
      : null;

  const sendRaw = (message: RoomWireMessage) => {
    if (destroyed) return;
    trackMsgId(message.msgId);
    try {
      broadcast?.postMessage(message);
    } catch {
      // Ignore closed channel
    }
    if (peerConn && peerConn.open) {
      try {
        peerConn.send(message);
      } catch {
        // Ignore transient data channel errors
      }
    }
  };

  const handleIncoming = (
    msg: RoomWireMessage,
    source: 'broadcast' | 'peerjs',
    sourceConn?: DataConnection
  ) => {
    if (destroyed || !msg || typeof msg !== 'object') return;
    if (msg.senderId === clientId) return;
    if (!trackMsgId(msg.msgId)) return;

    if (role === 'host') {
      if (msg.type === 'hello') {
        if (occupiedPeerId && occupiedPeerId !== msg.senderId) {
          const rejectMsg: RoomWireMessage = {
            type: 'room-full',
            msgId: makeMsgId(clientId),
            senderId: clientId,
            targetPeerId: msg.senderId,
            reason: 'Room is full (maximum 2 people allowed).',
          };
          if (source === 'peerjs' && sourceConn?.open) {
            try {
              sourceConn.send(rejectMsg);
              setTimeout(() => sourceConn.close(), 120);
            } catch {
              // ignore
            }
          } else {
            try {
              broadcast?.postMessage(rejectMsg);
            } catch {
              // ignore
            }
          }
          return;
        }

        occupiedPeerId = msg.senderId;
        if (source === 'peerjs' && sourceConn) {
          peerConn = sourceConn;
          occupiedPeerJsId = sourceConn.peer;
        }
        callbacks.onStatusChange({ status: 'connected' });
        callbacks.onMessage(msg);
        return;
      }

      if (occupiedPeerId && msg.senderId !== occupiedPeerId) {
        return;
      }

      if (msg.type === 'peer-left' && msg.senderId === occupiedPeerId) {
        occupiedPeerId = null;
        occupiedPeerJsId = null;
        if (peerConn) {
          try {
            peerConn.close();
          } catch {
            // ignore
          }
          peerConn = null;
        }
        callbacks.onRemoteMediaStream(null);
        callbacks.onStatusChange({ status: 'waiting' });
        callbacks.onMessage(msg);
        return;
      }
    } else {
      // Guest handling
      if (msg.type === 'room-full') {
        if (msg.targetPeerId && msg.targetPeerId !== clientId) return;
        callbacks.onStatusChange({ status: 'full', reason: msg.reason });
        return;
      }

      if (msg.type === 'welcome') {
        if (msg.targetPeerId && msg.targetPeerId !== clientId) return;
        occupiedPeerId = msg.senderId;
        callbacks.onStatusChange({ status: 'connected' });
        callbacks.onMessage(msg);
        syncMediaCall();
        return;
      }

      if (msg.type === 'peer-left') {
        occupiedPeerId = null;
        callbacks.onRemoteMediaStream(null);
        callbacks.onStatusChange({
          status: 'error',
          reason: 'Host ended the Share Canvas session.',
        });
        callbacks.onMessage(msg);
        return;
      }
    }

    callbacks.onMessage(msg);
  };

  if (broadcast) {
    broadcast.onmessage = (event: MessageEvent<RoomWireMessage>) => {
      handleIncoming(event.data, 'broadcast');
    };
  }

  const sendHello = () => {
    sendRaw({
      type: 'hello',
      msgId: makeMsgId(clientId),
      senderId: clientId,
      senderName,
      role,
    });
  };

  // Start local BroadcastChannel handshake immediately for guest
  if (role === 'guest') {
    queueMicrotask(() => {
      if (!destroyed) sendHello();
    });
  } else {
    queueMicrotask(() => {
      if (!destroyed && !occupiedPeerId) {
        callbacks.onStatusChange({ status: 'waiting' });
      }
    });
  }

  // Wire WebRTC PeerJS in parallel for real internet/phone-to-phone sessions
  const hostPeerId = `${PEER_HOST_PREFIX}${roomCode}`;
  const myPeerId = role === 'host' ? hostPeerId : `${hostPeerId}-g-${clientId.slice(0, 8)}`;

  const wireMediaCall = (call: MediaConnection) => {
    if (mediaCall && mediaCall !== call) {
      try {
        mediaCall.close();
      } catch {
        // ignore
      }
    }
    mediaCall = call;
    call.on('stream', (remoteStream) => {
      if (!destroyed) {
        callbacks.onRemoteMediaStream(remoteStream);
      }
    });
    call.on('close', () => {
      if (!destroyed && mediaCall === call) {
        callbacks.onRemoteMediaStream(null);
      }
    });
  };

  const syncMediaCall = () => {
    const outgoing = buildOutgoingStream();
    if (destroyed || !peerInstance || !peerInstance.open || !outgoing) {
      return;
    }
    const targetPeer = role === 'guest' ? hostPeerId : occupiedPeerJsId;
    if (!targetPeer) return;
    try {
      const call = peerInstance.call(targetPeer, outgoing);
      wireMediaCall(call);
    } catch {
      // Ignore transient WebRTC call errors
    }
  };

  void (async () => {
    try {
      const { Peer } = await import('peerjs');
      if (destroyed) return;

      const peer = new Peer(myPeerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      peerInstance = peer;

      peer.on('call', (call) => {
        if (destroyed) {
          call.close();
          return;
        }
        wireMediaCall(call);
        try {
          const outgoing = buildOutgoingStream();
          call.answer(outgoing ?? undefined);
        } catch {
          // ignore
        }
      });

      if (role === 'host') {
        peer.on('connection', (conn) => {
          const meta = conn.metadata as { senderId?: string } | undefined;
          const incomingSenderId = meta?.senderId ?? conn.peer;

          if (occupiedPeerId && occupiedPeerId !== incomingSenderId) {
            conn.on('open', () => {
              try {
                conn.send({
                  type: 'room-full',
                  msgId: makeMsgId(clientId),
                  senderId: clientId,
                  targetPeerId: incomingSenderId,
                  reason: 'Room is full (maximum 2 people allowed).',
                } satisfies RoomWireMessage);
                setTimeout(() => conn.close(), 120);
              } catch {
                // ignore
              }
            });
            return;
          }

          peerConn = conn;
          occupiedPeerJsId = conn.peer;
          conn.on('data', (data) => {
            handleIncoming(data as RoomWireMessage, 'peerjs', conn);
          });
          conn.on('close', () => {
            if (!destroyed && peerConn === conn) {
              peerConn = null;
              occupiedPeerId = null;
              occupiedPeerJsId = null;
              callbacks.onRemoteMediaStream(null);
              callbacks.onStatusChange({ status: 'waiting' });
              callbacks.onMessage({
                type: 'peer-left',
                msgId: makeMsgId(clientId),
                senderId: incomingSenderId,
              });
            }
          });
        });
      } else {
        peer.on('open', () => {
          if (destroyed) return;
          const conn = peer.connect(hostPeerId, {
            reliable: true,
            metadata: { senderId: clientId, senderName },
          });
          peerConn = conn;
          occupiedPeerJsId = hostPeerId;

          conn.on('open', () => {
            if (!destroyed) {
              sendHello();
            }
          });
          conn.on('data', (data) => {
            handleIncoming(data as RoomWireMessage, 'peerjs', conn);
          });
          conn.on('close', () => {
            if (!destroyed && peerConn === conn) {
              peerConn = null;
            }
          });
        });
      }

      peer.on('error', () => {
        // Keep BroadcastChannel active cleanly when signaling broker is unreachable/offline.
      });
    } catch {
      // PeerJS unavailable; BroadcastChannel still handles same-browser testing cleanly.
    }
  })();

  return {
    send(message: RoomWireMessage): void {
      sendRaw(message);
    },
    setLocalMediaStreams({ audioStream, videoStream }): void {
      audioStreamRef = audioStream;
      videoStreamRef = videoStream;
      if (audioStream || videoStream) {
        syncMediaCall();
      } else {
        stopClonedOutgoingStream();
        if (mediaCall) {
          try {
            mediaCall.close();
          } catch {
            // ignore
          }
          mediaCall = null;
        }
      }
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      stopClonedOutgoingStream();
      try {
        const leaveMsg: RoomWireMessage = {
          type: 'peer-left',
          msgId: makeMsgId(clientId),
          senderId: clientId,
        };
        broadcast?.postMessage(leaveMsg);
        if (peerConn && peerConn.open) {
          peerConn.send(leaveMsg);
        }
      } catch {
        // ignore
      }
      try {
        mediaCall?.close();
      } catch {
        // ignore
      }
      try {
        peerConn?.close();
      } catch {
        // ignore
      }
      try {
        peerInstance?.destroy();
      } catch {
        // ignore
      }
      try {
        broadcast?.close();
      } catch {
        // ignore
      }
    },
  };
}
