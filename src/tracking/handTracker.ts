import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { DetectedHandInput } from './types';

export interface HandLandmarkDetector {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): DetectedHandInput[];
  close(): void;
}

const WASM_BASE_PATH = '/mediapipe/wasm';
const MODEL_ASSET_PATH = '/models/hand_landmarker.task';

export async function createMediaPipeHandTracker(): Promise<HandLandmarkDetector> {
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);

  let landmarker: HandLandmarker;
  try {
    landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_PATH,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
  } catch {
    // Fallback to CPU delegate when WebGL/GPU delegate is unavailable.
    landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_ASSET_PATH,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
  }

  let lastTimestamp = -1;

  return {
    detectForVideo(video: HTMLVideoElement, timestampMs: number): DetectedHandInput[] {
      const safeTimestamp = timestampMs > lastTimestamp ? timestampMs : lastTimestamp + 1;
      lastTimestamp = safeTimestamp;

      const result = landmarker.detectForVideo(video, safeTimestamp);
      if (!result.landmarks || result.landmarks.length === 0) {
        return [];
      }

      return result.landmarks.map((landmarks, idx) => ({
        landmarks,
        handedness: result.handednesses?.[idx]?.[0]?.categoryName,
      }));
    },
    close(): void {
      landmarker.close();
    },
  };
}
