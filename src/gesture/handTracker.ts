import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandDetectionFrame, Landmark3D } from '../types/landmarks';

const LOCAL_MEDIAPIPE_WASM = '/mediapipe/wasm';
const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export type TrackerInitStatus = 'idle' | 'loading' | 'ready' | 'error';

export class HandTrackerRunner {
  private landmarker: HandLandmarker | null = null;
  private status: TrackerInitStatus = 'idle';
  private errorMessage: string | null = null;
  private lastVideoTime = -1;

  getStatus(): { status: TrackerInitStatus; error: string | null } {
    return { status: this.status, error: this.errorMessage };
  }

  async initialize(): Promise<boolean> {
    if (this.landmarker && this.status === 'ready') return true;
    if (this.status === 'loading') return false;

    this.status = 'loading';
    this.errorMessage = null;

    try {
      let vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
      try {
        vision = await FilesetResolver.forVisionTasks(LOCAL_MEDIAPIPE_WASM);
      } catch {
        vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
      }

      try {
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: HAND_LANDMARKER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      } catch {
        // Fallback to CPU WASM delegate if WebGL2/GPU delegate fails on device
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: HAND_LANDMARKER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }

      this.status = 'ready';
      return true;
    } catch (err) {
      this.status = 'error';
      this.errorMessage =
        err instanceof Error
          ? err.message
          : 'Gagal menginisialisasi MediaPipe HandLandmarker.';
      return false;
    }
  }

  detectVideoFrame(
    videoEl: HTMLVideoElement,
    timestampMs: number
  ): HandDetectionFrame | null {
    if (!this.landmarker || this.status !== 'ready') return null;
    if (videoEl.readyState < 2 || videoEl.videoWidth === 0) return null;

    if (videoEl.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = videoEl.currentTime;

    const result = this.landmarker.detectForVideo(videoEl, timestampMs);
    const hands: Landmark3D[][] = (result.landmarks ?? []).map((hand) =>
      hand.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z }))
    );

    const handedness: Array<'Left' | 'Right'> = (result.handedness ?? []).map(
      (cats) => (cats[0]?.categoryName === 'Left' ? 'Left' : 'Right')
    );

    const confidences: number[] = (result.handedness ?? []).map(
      (cats) => cats[0]?.score ?? 0.85
    );

    return {
      hands,
      handedness,
      confidences,
      timestamp: timestampMs,
    };
  }

  close(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.status = 'idle';
    this.lastVideoTime = -1;
  }
}

/**
 * Generates a realistic 21-landmark hand frame for "Test Mode (Simulate Hand)"
 * so every spatial gesture rule (canvas gate, UI click, palm-pan, calibration)
 * can be verified deterministically without a physical webcam.
 */
export function buildSimulatedHandFrame(params: {
  normX: number; // 0..1 screen normalized X (already post-mirroring perspective, converted back for pipeline)
  normY: number; // 0..1 screen normalized Y
  isPinching: boolean;
  isMiddlePanPinching: boolean;
  mirrorX: boolean;
  timestamp: number;
}): HandDetectionFrame {
  // Inverse active margin mapping [0.08..0.92] so pointer lands accurately on cursor
  const mappedX = 0.08 + params.normX * 0.84;
  const rawIndexX = params.mirrorX ? 1 - mappedX : mappedX;
  const rawIndexY = 0.08 + params.normY * 0.84;

  const palmScale = 0.16;
  const pinchGap = params.isPinching ? 0.025 : 0.11;
  const middleGap = params.isMiddlePanPinching ? 0.026 : 0.13;

  const landmarks: Landmark3D[] = Array.from({ length: 21 }, (_, idx) => ({
    x: rawIndexX + (idx % 5) * 0.008,
    y: rawIndexY + 0.12,
    z: 0,
  }));

  // Wrist (0) & Middle MCP (9) establish palmScale = 0.16
  landmarks[0] = { x: rawIndexX, y: rawIndexY + palmScale + 0.08, z: 0 };
  landmarks[9] = { x: rawIndexX, y: rawIndexY + 0.08, z: 0 };
  // Index MCP (5) & Index Tip (8)
  landmarks[5] = { x: rawIndexX - 0.02, y: rawIndexY + 0.07, z: 0 };
  landmarks[8] = { x: rawIndexX, y: rawIndexY, z: -0.02 };
  // Thumb Tip (4) moves close to Index Tip (8) on pinch, or Middle Tip (12) on pan
  if (params.isMiddlePanPinching) {
    landmarks[12] = { x: rawIndexX + 0.03, y: rawIndexY + 0.01, z: -0.01 };
    landmarks[4] = {
      x: rawIndexX + 0.03 + middleGap * 0.5,
      y: rawIndexY + 0.01 + middleGap * 0.5,
      z: -0.01,
    };
  } else {
    landmarks[4] = {
      x: rawIndexX + pinchGap * 0.7,
      y: rawIndexY + pinchGap * 0.7,
      z: -0.01,
    };
    landmarks[12] = { x: rawIndexX + 0.035, y: rawIndexY - 0.015, z: 0 };
  }

  return {
    hands: [landmarks],
    handedness: ['Right'],
    confidences: [0.99],
    timestamp: params.timestamp,
    isSimulated: true,
  };
}
