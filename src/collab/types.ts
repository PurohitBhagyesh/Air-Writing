import type { Point, Stroke } from '../tracking/types';

export type RoomRole = 'host' | 'guest';

export type RoomStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'connected'
  | 'full'
  | 'error';

export type ShareMode = 'split' | 'codraw';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  isSelf: boolean;
  timestampMs: number;
  text?: string;
  imageDataUrl?: string;
  promptWord?: string;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  fromSelf: boolean;
  createdAtMs: number;
}

export interface RemoteCursorPayload {
  handDetected: boolean;
  isPinching: boolean;
  cursor: Point | null;
  color: string;
  size: number;
  activeStroke: Stroke | null;
}

export interface RemoteCanvasState {
  strokes: Stroke[];
  cursor: RemoteCursorPayload | null;
}

export type RoomWireMessage =
  | {
      type: 'hello';
      msgId: string;
      senderId: string;
      senderName: string;
      role: RoomRole;
    }
  | {
      type: 'welcome';
      msgId: string;
      senderId: string;
      senderName: string;
      targetPeerId: string;
      strokes: Stroke[];
      shareMode: ShareMode;
      promptWord: string | null;
      roundEndAtMs: number | null;
      faceEnabled: boolean;
      micEnabled: boolean;
      mirrored: boolean;
    }
  | {
      type: 'room-full';
      msgId: string;
      senderId: string;
      targetPeerId: string;
      reason: string;
    }
  | {
      type: 'peer-left';
      msgId: string;
      senderId: string;
    }
  | {
      type: 'sync-strokes';
      msgId: string;
      senderId: string;
      strokes: Stroke[];
    }
  | {
      type: 'cursor';
      msgId: string;
      senderId: string;
      payload: RemoteCursorPayload;
    }
  | {
      type: 'chat';
      msgId: string;
      senderId: string;
      message: Omit<ChatMessage, 'isSelf'>;
    }
  | {
      type: 'reaction';
      msgId: string;
      senderId: string;
      id: string;
      emoji: string;
    }
  | {
      type: 'mic-state';
      msgId: string;
      senderId: string;
      micEnabled: boolean;
    }
  | {
      type: 'media-state';
      msgId: string;
      senderId: string;
      faceEnabled: boolean;
      micEnabled: boolean;
      mirrored: boolean;
    }
  | {
      type: 'share-mode';
      msgId: string;
      senderId: string;
      shareMode: ShareMode;
    }
  | {
      type: 'prompt';
      msgId: string;
      senderId: string;
      promptWord: string | null;
    }
  | {
      type: 'timer';
      msgId: string;
      senderId: string;
      roundEndAtMs: number | null;
    };
