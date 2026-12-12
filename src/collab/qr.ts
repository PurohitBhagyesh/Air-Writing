import QRCode from 'qrcode';

export function buildRoomInviteUrl(roomCode: string, baseHref?: string): string {
  const source =
    baseHref ?? (typeof window !== 'undefined' ? window.location.href : 'https://airwritingcanvas.vercel.app/');
  const url = new URL(source);
  url.searchParams.set('room', roomCode);
  return url.toString();
}

export async function generateRoomQrDataUrl(inviteUrl: string): Promise<string> {
  return QRCode.toDataURL(inviteUrl, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#072b2c',
      light: '#eef4ec',
    },
  });
}
