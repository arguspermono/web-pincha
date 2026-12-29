export interface Landmark3D {
  x: number;
  y: number;
  z: number;
}

export type GestureModeState =
  | 'IDLE'
  | 'HOVER_UI'
  | 'PINCH_UI'
  | 'DRAW_ACTIVE'
  | 'PAN_ZOOM';

export type PinchOriginZone = 'NONE' | 'INSIDE_CANVAS' | 'OUTSIDE_CANVAS';

export interface CalibrationConfig {
  /** Normalized pinch distance (relative to palm scale) to ENTER pinch state */
  pinchEnterRatio: number;
  /** Normalized pinch distance (relative to palm scale) to EXIT pinch state (hysteresis > enter) */
  pinchExitRatio: number;
  /** Raw open-hand span recorded during calibration */
  referenceOpenDistance: number;
  /** Raw pinched distance recorded during calibration */
  referencePinchDistance: number;
  /** EMA / One-Euro smoothing factor (0.08 = ultra smooth, 0.85 = raw responsive) */
  pointerSmoothing: number;
  /** Debounce frames required before committing pinch transition */
  debounceFrames: number;
  /** Mirror webcam X coordinate */
  mirrorX: boolean;
  /** Enable palm/two-hand pan & zoom gesture */
  enableSpatialPanZoom: boolean;
}

export interface HandDetectionFrame {
  hands: Landmark3D[][];
  handedness: Array<'Left' | 'Right'>;
  confidences: number[];
  timestamp: number;
  isSimulated?: boolean;
}

export interface VirtualPointerState {
  visible: boolean;
  /** Viewport X in CSS pixels */
  screenX: number;
  /** Viewport Y in CSS pixels */
  screenY: number;
  /** Normalized 0..1 distance between thumb tip (4) and index tip (8) relative to open threshold */
  pinchProgress: number;
  /** Raw normalized ratio (thumb-index distance / palm reference length) */
  pinchRatio: number;
  isPinched: boolean;
  isInsideCanvas: boolean;
  /** Locked when user pinches outside canvas and drags inside canvas */
  blockedOutsidePinchEntry: boolean;
  state: GestureModeState;
  originZone: PinchOriginZone;
  confidence: number;
  fps: number;
  handsCount: number;
  isSimulated: boolean;
}

export const HAND_LANDMARK_INDICES = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_TIP: 20,
} as const;

export const DEFAULT_CALIBRATION: CalibrationConfig = {
  pinchEnterRatio: 0.34,
  pinchExitRatio: 0.48,
  referenceOpenDistance: 0.16,
  referencePinchDistance: 0.03,
  pointerSmoothing: 0.36,
  debounceFrames: 2,
  mirrorX: false,
  enableSpatialPanZoom: true,
};

const CALIBRATION_STORAGE_KEY = 'pincha.calibration.v2';

export function loadCalibrationConfig(): CalibrationConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_CALIBRATION };
  try {
    const raw = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CALIBRATION };
    const parsed = JSON.parse(raw) as Partial<CalibrationConfig>;
    return {
      ...DEFAULT_CALIBRATION,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_CALIBRATION };
  }
}

export function saveCalibrationConfig(config: CalibrationConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

