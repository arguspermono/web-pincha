import {
  HAND_LANDMARK_INDICES,
  type CalibrationConfig,
  type GestureModeState,
  type HandDetectionFrame,
  type Landmark3D,
  type PinchOriginZone,
  type VirtualPointerState,
} from '../types/landmarks';
import { PointerSmoother2D } from './smoothing';

export interface SpatialCallbacks {
  /** Returns true ONLY if (screenX, screenY) is strictly inside the drawable canvas area and not covered by floating UI */
  checkIsInsideCanvas: (screenX: number, screenY: number) => boolean;
  onUiHover: (screenX: number, screenY: number) => void;
  onUiPinchStart: (screenX: number, screenY: number) => void;
  onUiPinchMove: (screenX: number, screenY: number) => void;
  onUiPinchEnd: (screenX: number, screenY: number) => void;
  onCanvasDrawStart: (screenX: number, screenY: number) => void;
  onCanvasDrawMove: (screenX: number, screenY: number) => void;
  onCanvasDrawEnd: (screenX: number, screenY: number) => void;
  onSpatialPanZoom: (deltaPanX: number, deltaPanY: number, scaleMultiplier: number) => void;
}

function distance2D(a: Landmark3D, b: Landmark3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Maps normalized camera coordinate [0.08..0.92] -> [0..1] so corners are comfortably reachable */
function mapActiveCameraMargin(norm: number): number {
  const margin = 0.08;
  const span = 1 - margin * 2;
  return Math.max(0, Math.min(1, (norm - margin) / span));
}

export class GestureStateMachine {
  private readonly smoother = new PointerSmoother2D();
  private isPinched = false;
  private pendingPinchFrames = 0;
  private pendingReleaseFrames = 0;
  private originZone: PinchOriginZone = 'NONE';
  private blockedOutsidePinchEntry = false;
  private state: GestureModeState = 'IDLE';

  // Spatial Pan/Zoom tracking state
  private panAnchor: { x: number; y: number; handSpan: number | null } | null = null;
  private missingHandFrames = 0;

  // FPS counter
  private lastFrameTs = 0;
  private smoothedFps = 0;

  // Latest raw thumb-index distance for calibration modal sampling
  private latestRawThumbIndexDist = 0.12;
  private latestPalmScale = 0.16;

  getLatestCalibrationSample(): { rawDistance: number; palmScale: number; ratio: number } {
    return {
      rawDistance: this.latestRawThumbIndexDist,
      palmScale: this.latestPalmScale,
      ratio: this.latestRawThumbIndexDist / Math.max(0.04, this.latestPalmScale),
    };
  }

  reset(callbacks?: SpatialCallbacks, lastX = 0, lastY = 0): void {
    if (this.isPinched && callbacks) {
      if (this.originZone === 'INSIDE_CANVAS') {
        callbacks.onCanvasDrawEnd(lastX, lastY);
      } else if (this.originZone === 'OUTSIDE_CANVAS') {
        callbacks.onUiPinchEnd(lastX, lastY);
      }
    }
    this.smoother.reset();
    this.isPinched = false;
    this.pendingPinchFrames = 0;
    this.pendingReleaseFrames = 0;
    this.originZone = 'NONE';
    this.blockedOutsidePinchEntry = false;
    this.panAnchor = null;
    this.state = 'IDLE';
  }

  processFrame(
    frame: HandDetectionFrame,
    viewportWidth: number,
    viewportHeight: number,
    calibration: CalibrationConfig,
    callbacks: SpatialCallbacks,
    prevPointer: VirtualPointerState
  ): VirtualPointerState {
    // Update FPS estimate
    if (this.lastFrameTs > 0) {
      const dt = frame.timestamp - this.lastFrameTs;
      if (dt > 0 && dt < 500) {
        const instFps = 1000 / dt;
        this.smoothedFps =
          this.smoothedFps === 0 ? instFps : this.smoothedFps * 0.85 + instFps * 0.15;
      }
    }
    this.lastFrameTs = frame.timestamp;

    const primaryHand = frame.hands[0];
    if (!primaryHand || primaryHand.length < 21) {
      this.missingHandFrames++;
      // Gracefully finalize active stroke if hand leaves camera frame for >3 frames
      if (this.missingHandFrames >= 3) {
        this.reset(callbacks, prevPointer.screenX, prevPointer.screenY);
      }
      return {
        ...prevPointer,
        visible: false,
        isPinched: false,
        blockedOutsidePinchEntry: false,
        state: 'IDLE',
        originZone: 'NONE',
        handsCount: 0,
        fps: Math.round(this.smoothedFps),
      };
    }

    this.missingHandFrames = 0;

    const wrist = primaryHand[HAND_LANDMARK_INDICES.WRIST]!;
    const middleMcp = primaryHand[HAND_LANDMARK_INDICES.MIDDLE_MCP]!;
    const thumbTip = primaryHand[HAND_LANDMARK_INDICES.THUMB_TIP]!;
    const indexTip = primaryHand[HAND_LANDMARK_INDICES.INDEX_TIP]!;
    const middleTip = primaryHand[HAND_LANDMARK_INDICES.MIDDLE_TIP]!;

    // 1. Mirror X & map active camera region to viewport coordinates
    const mirroredNormX = calibration.mirrorX ? 1 - indexTip.x : indexTip.x;
    const mappedNormX = mapActiveCameraMargin(mirroredNormX);
    const mappedNormY = mapActiveCameraMargin(indexTip.y);

    const smoothed = this.smoother.filter(
      mappedNormX * viewportWidth,
      mappedNormY * viewportHeight,
      calibration.pointerSmoothing,
      frame.timestamp
    );

    const screenX = Math.max(0, Math.min(viewportWidth, smoothed.x));
    const screenY = Math.max(0, Math.min(viewportHeight, smoothed.y));

    // 2. Compute scale-invariant pinch ratio (Thumb Tip 4 <-> Index Tip 8 relative to palm size)
    const palmScale = Math.max(0.05, distance2D(wrist, middleMcp));
    const rawPinchDist = distance2D(thumbTip, indexTip);
    const pinchRatio = rawPinchDist / palmScale;

    this.latestRawThumbIndexDist = rawPinchDist;
    this.latestPalmScale = palmScale;

    // 3. Optional Spatial Pan/Zoom Check (ONLY when no active index-thumb stroke or UI pinch is running!)
    const secondaryHand = frame.hands[1];
    let wantsPanZoom = false;
    let currentSpan: number | null = null;
    let panRefX = screenX;
    let panRefY = screenY;

    if (calibration.enableSpatialPanZoom && !this.isPinched) {
      if (secondaryHand && secondaryHand.length >= 21) {
        // Two-hand pinch-zoom & pan: both hands pinch thumb(4) + index(8) simultaneously
        // Wait: if primary hand isn't latched into single-hand draw yet, check secondary hand pinch
        const secWrist = secondaryHand[HAND_LANDMARK_INDICES.WRIST]!;
        const secMidMcp = secondaryHand[HAND_LANDMARK_INDICES.MIDDLE_MCP]!;
        const secThumb = secondaryHand[HAND_LANDMARK_INDICES.THUMB_TIP]!;
        const secIndex = secondaryHand[HAND_LANDMARK_INDICES.INDEX_TIP]!;
        const secScale = Math.max(0.05, distance2D(secWrist, secMidMcp));
        const secPinchRatio = distance2D(secThumb, secIndex) / secScale;

        if (
          pinchRatio <= calibration.pinchExitRatio &&
          secPinchRatio <= calibration.pinchExitRatio
        ) {
          wantsPanZoom = true;
          const secX =
            mapActiveCameraMargin(calibration.mirrorX ? 1 - secIndex.x : secIndex.x) *
            viewportWidth;
          const secY = mapActiveCameraMargin(secIndex.y) * viewportHeight;
          currentSpan = Math.max(30, Math.hypot(screenX - secX, screenY - secY));
          panRefX = (screenX + secX) * 0.5;
          panRefY = (screenY + secY) * 0.5;
        }
      }

      // Single-hand Middle-Finger (12) + Thumb (4) pinch while Index (8) stays extended -> Spatial Pan
      if (!wantsPanZoom) {
        const middlePinchRatio = distance2D(thumbTip, middleTip) / palmScale;
        const indexClearlyOpen = pinchRatio > calibration.pinchExitRatio * 1.12;
        if (middlePinchRatio <= calibration.pinchEnterRatio && indexClearlyOpen) {
          wantsPanZoom = true;
          currentSpan = null;
        }
      }
    }

    if (wantsPanZoom && !this.isPinched) {
      this.state = 'PAN_ZOOM';
      this.pendingPinchFrames = 0;
      if (!this.panAnchor) {
        this.panAnchor = { x: panRefX, y: panRefY, handSpan: currentSpan };
      } else {
        const dx = panRefX - this.panAnchor.x;
        const dy = panRefY - this.panAnchor.y;
        let scaleMult = 1;
        if (currentSpan !== null && this.panAnchor.handSpan !== null) {
          scaleMult = currentSpan / this.panAnchor.handSpan;
        }
        callbacks.onSpatialPanZoom(dx, dy, scaleMult);
        this.panAnchor = { x: panRefX, y: panRefY, handSpan: currentSpan };
      }

      return {
        visible: true,
        screenX,
        screenY,
        pinchProgress: 0,
        pinchRatio,
        isPinched: false,
        isInsideCanvas: callbacks.checkIsInsideCanvas(screenX, screenY),
        blockedOutsidePinchEntry: false,
        state: 'PAN_ZOOM',
        originZone: 'NONE',
        confidence: frame.confidences[0] ?? 0.9,
        fps: Math.round(this.smoothedFps),
        handsCount: frame.hands.length,
        isSimulated: Boolean(frame.isSimulated),
      };
    } else {
      this.panAnchor = null;
    }

    // 4. Hysteresis + Debounce Pinch Evaluation
    const isInsideCanvas = callbacks.checkIsInsideCanvas(screenX, screenY);
    const debounceTarget = Math.max(1, calibration.debounceFrames);

    if (!this.isPinched) {
      if (pinchRatio <= calibration.pinchEnterRatio) {
        this.pendingPinchFrames++;
        if (this.pendingPinchFrames >= debounceTarget) {
          this.isPinched = true;
          this.pendingPinchFrames = 0;
          this.pendingReleaseFrames = 0;

          // STRICT CANVAS-SCOPED PINCH GATE AT PINCH ONSET
          if (isInsideCanvas) {
            this.originZone = 'INSIDE_CANVAS';
            this.blockedOutsidePinchEntry = false;
            this.state = 'DRAW_ACTIVE';
            callbacks.onCanvasDrawStart(screenX, screenY);
          } else {
            this.originZone = 'OUTSIDE_CANVAS';
            this.blockedOutsidePinchEntry = false;
            this.state = 'PINCH_UI';
            callbacks.onUiPinchStart(screenX, screenY);
          }
        }
      } else {
        this.pendingPinchFrames = 0;
      }
    } else {
      // Currently pinched: require crossing pinchExitRatio (> pinchEnterRatio) to release
      if (pinchRatio >= calibration.pinchExitRatio) {
        this.pendingReleaseFrames++;
        if (this.pendingReleaseFrames >= debounceTarget) {
          const prevOrigin = this.originZone;
          this.isPinched = false;
          this.pendingReleaseFrames = 0;
          this.pendingPinchFrames = 0;
          this.originZone = 'NONE';
          this.blockedOutsidePinchEntry = false;

          if (prevOrigin === 'INSIDE_CANVAS') {
            callbacks.onCanvasDrawEnd(screenX, screenY);
          } else if (prevOrigin === 'OUTSIDE_CANVAS') {
            callbacks.onUiPinchEnd(screenX, screenY);
          }
        }
      } else {
        this.pendingReleaseFrames = 0;
      }
    }

    // 5. Continuous State Dispatch while Pinched or Hovering
    if (this.isPinched) {
      if (this.originZone === 'INSIDE_CANVAS') {
        this.state = 'DRAW_ACTIVE';
        callbacks.onCanvasDrawMove(screenX, screenY);
      } else {
        // Pinch started OUTSIDE canvas: strictly lock out drawing even if hand slides over canvas!
        this.state = 'PINCH_UI';
        this.blockedOutsidePinchEntry = isInsideCanvas;
        callbacks.onUiPinchMove(screenX, screenY);
      }
    } else {
      this.state = isInsideCanvas ? 'IDLE' : 'HOVER_UI';
      callbacks.onUiHover(screenX, screenY);
    }

    // Normalized pinch proximity 0 (wide open) -> 1 (pinch threshold reached)
    const openRef = Math.max(calibration.pinchExitRatio * 1.45, 0.72);
    const pinchProgress = Math.max(
      0,
      Math.min(
        1,
        (openRef - pinchRatio) / Math.max(0.05, openRef - calibration.pinchEnterRatio)
      )
    );

    return {
      visible: true,
      screenX,
      screenY,
      pinchProgress,
      pinchRatio,
      isPinched: this.isPinched,
      isInsideCanvas,
      blockedOutsidePinchEntry: this.blockedOutsidePinchEntry,
      state: this.state,
      originZone: this.originZone,
      confidence: frame.confidences[0] ?? 0.9,
      fps: Math.round(this.smoothedFps),
      handsCount: frame.hands.length,
      isSimulated: Boolean(frame.isSimulated),
    };
  }
}
