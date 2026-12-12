import type { CameraErrorInfo } from './types';

export function createCameraDisconnectedError(): CameraErrorInfo {
  return {
    kind: 'camera-disconnected',
    title: 'Camera disconnected',
    message:
      'Your webcam stream stopped unexpectedly. Any strokes you already drew were preserved.',
    recoveryHint:
      'Reconnect your camera or check system privacy settings, then select Try Again.',
  };
}

export function mapCameraError(error: unknown): CameraErrorInfo {
  const name =
    error instanceof DOMException || error instanceof Error ? error.name : '';
  const rawMessage =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    rawMessage.includes('permission') ||
    rawMessage.includes('denied')
  ) {
    return {
      kind: 'permission-denied',
      title: 'Camera permission was denied',
      message:
        'Air Writing needs temporary camera access on your device to track your fingertip. Video frames never leave your browser.',
      recoveryHint:
        'Click the camera or lock icon in your browser address bar, set Camera to Allow, and select Try Again.',
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    rawMessage.includes('not found') ||
    rawMessage.includes('no camera') ||
    rawMessage.includes('requested device not found')
  ) {
    return {
      kind: 'no-camera',
      title: 'No camera detected',
      message:
        'We could not find an available webcam or camera input on this device.',
      recoveryHint:
        'Connect a webcam or enable your built-in camera in system settings, then click Try Again.',
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    rawMessage.includes('in use') ||
    rawMessage.includes('could not start video source')
  ) {
    return {
      kind: 'camera-in-use',
      title: 'Camera is busy or unreadable',
      message:
        'Another app or browser tab may currently have exclusive access to your webcam.',
      recoveryHint:
        'Close video calls or other apps using the camera and select Try Again.',
    };
  }

  if (
    name === 'UnsupportedError' ||
    rawMessage.includes('mediadevices') ||
    rawMessage.includes('getusermedia')
  ) {
    return {
      kind: 'unsupported',
      title: 'Camera access is unavailable in this context',
      message:
        'Your browser cannot access the camera here. Camera APIs require HTTPS or localhost.',
      recoveryHint:
        'Open Air Writing in a modern browser over https:// or http://localhost.',
    };
  }

  if (rawMessage.includes('landmarker') || rawMessage.includes('wasm') || rawMessage.includes('model')) {
    return {
      kind: 'tracker-load-failed',
      title: 'Hand tracker failed to initialize',
      message:
        'The local hand-tracking engine could not be loaded.',
      recoveryHint:
        'Reload the page or verify WebAssembly and WebGL are enabled in your browser.',
    };
  }

  return {
    kind: 'unknown',
    title: 'Could not start camera',
    message:
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected error occurred while starting your webcam.',
    recoveryHint: 'Check your camera connection and browser permissions, then try again.',
  };
}
