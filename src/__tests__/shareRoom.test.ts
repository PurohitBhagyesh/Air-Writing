import { describe, expect, it } from 'vitest';
import {
  generateSixDigitCode,
  pickNextPrompt,
  sanitizeRoomCode,
  STUDIO_FUN_PROMPTS,
} from '../collab/prompts';
import { buildRoomInviteUrl, generateRoomQrDataUrl } from '../collab/qr';
import { createRoomTransport, nextMessageId } from '../collab/roomTransport';
import type { RoomWireMessage } from '../collab/types';

describe('Share Canvas room helpers', () => {
  it('generates valid 6-digit room codes and sanitizes inputs', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateSixDigitCode();
      expect(code).toMatch(/^\d{6}$/);
    }
    expect(sanitizeRoomCode('48a2-91b799')).toBe('482917');
  });

  it('builds a shareable room URL and renders an offline QR code data URL', async () => {
    const url = buildRoomInviteUrl('482917', 'https://airwritingcanvas.vercel.app/');
    expect(url).toBe('https://airwritingcanvas.vercel.app/?room=482917');

    const qr = await generateRoomQrDataUrl(url);
    expect(qr.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('picks a different fun drawing prompt on each cycle', () => {
    const first = STUDIO_FUN_PROMPTS[0];
    const next = pickNextPrompt(first);
    expect(next).not.toBe(first);
    expect(STUDIO_FUN_PROMPTS).toContain(next);
  });
});

describe('RoomTransport max-2 capacity & sync', () => {
  it('allows host + 1 guest (max 2) and rejects a 3rd participant', async () => {
    const code = generateSixDigitCode();
    const hostMsgs: RoomWireMessage[] = [];
    const guestMsgs: RoomWireMessage[] = [];
    let guestStatus = '';
    let thirdStatus = '';

    const host = createRoomTransport({
      roomCode: code,
      role: 'host',
      clientId: 'host-1',
      senderName: 'Host',
      callbacks: {
        onStatusChange: () => {},
        onRemoteMediaStream: () => {},
        onMessage: (msg) => {
          hostMsgs.push(msg);
          if (msg.type === 'hello') {
            host.send({
              type: 'welcome',
              msgId: nextMessageId('host-1'),
              senderId: 'host-1',
              senderName: 'Host',
              targetPeerId: msg.senderId,
              strokes: [],
              shareMode: 'split',
              promptWord: null,
              roundEndAtMs: null,
              faceEnabled: true,
              micEnabled: false,
              mirrored: true,
            });
          }
        },
      },
    });

    const guest1 = createRoomTransport({
      roomCode: code,
      role: 'guest',
      clientId: 'guest-1',
      senderName: 'Guest 1',
      callbacks: {
        onStatusChange: (e) => {
          guestStatus = e.status;
        },
        onRemoteMediaStream: () => {},
        onMessage: (msg) => {
          guestMsgs.push(msg);
        },
      },
    });

    await new Promise((r) => setTimeout(r, 80));
    expect(guestStatus).toBe('connected');
    expect(hostMsgs.some((m) => m.type === 'hello' && m.senderId === 'guest-1')).toBe(true);

    const thirdPeer = createRoomTransport({
      roomCode: code,
      role: 'guest',
      clientId: 'guest-2',
      senderName: 'Third Wheel',
      callbacks: {
        onStatusChange: (e) => {
          thirdStatus = e.status;
        },
        onRemoteMediaStream: () => {},
        onMessage: () => {},
      },
    });

    await new Promise((r) => setTimeout(r, 80));
    expect(thirdStatus).toBe('full');

    // Verify connected guest receives live chat messages cleanly
    host.send({
      type: 'chat',
      msgId: nextMessageId('host-1'),
      senderId: 'host-1',
      message: {
        id: 'chat-1',
        senderId: 'host-1',
        senderName: 'Host',
        timestampMs: Date.now(),
        text: 'Hello friend!',
      },
    });

    await new Promise((r) => setTimeout(r, 60));
    expect(guestMsgs.some((m) => m.type === 'chat' && m.message.text === 'Hello friend!')).toBe(
      true
    );

    // Verify media-state (face + mic + mirror) syncs cleanly
    host.send({
      type: 'media-state',
      msgId: nextMessageId('host-1'),
      senderId: 'host-1',
      faceEnabled: true,
      micEnabled: true,
      mirrored: false,
    });
    await new Promise((r) => setTimeout(r, 40));
    expect(
      guestMsgs.some(
        (m) => m.type === 'media-state' && m.faceEnabled === true && m.mirrored === false
      )
    ).toBe(true);

    thirdPeer.destroy();
    guest1.destroy();
    host.destroy();
  });
});
