import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Download,
  FileCode2,
  FileJson,
  Grid3X3,
  Magnet,
  Maximize2,
  Pause,
  Play,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type EphemeralOverlayEntry,
  findItemById,
  hitTestClosedShapeForFill,
  hitTestDocument,
  renderDocumentToCanvas,
  sampleHexColorFromCanvas,
  translateDrawableItem,
} from './canvas/engine';
import {
  exportDocumentAsJson,
  exportDocumentAsPng,
  exportDocumentAsSvg,
  parseDocumentFromJson,
} from './canvas/exporters';
import {
  type HistoryStack,
  commitHistory,
  createHistoryStack,
  redoHistory,
  replacePresentWithoutHistory,
  undoHistory,
} from './canvas/history';
import {
  addLayerToDoc,
  appendItemToActiveLayer,
  clearActiveLayer,
  clearEntireDocument,
  createId,
  createInitialDocument,
  getActiveLayer,
  removeLayerFromDoc,
  reorderLayer,
  toggleLayerLock,
  toggleLayerVisibility,
  updateLayerOpacity,
} from './canvas/layers';
import {
  StrokeStabilizer,
  simplifyStrokePoints,
  snapCoordinate,
} from './canvas/stabilizer';
import { CalibrationModal } from './components/CalibrationModal';
import { GestureHud } from './components/GestureHud';
import { Inspector } from './components/Inspector';
import { LayerPanel } from './components/LayerPanel';
import { Toolbar } from './components/Toolbar';
import { CameraManager } from './gesture/cameraManager';
import {
  HandTrackerRunner,
  buildSimulatedHandFrame,
} from './gesture/handTracker';
import { GestureStateMachine } from './gesture/stateMachine';
import { SpatialUiHitTester } from './gesture/uiHitTester';
import type { DocumentState, DrawableItem } from './types/document';
import {
  loadCalibrationConfig,
  saveCalibrationConfig,
  type CalibrationConfig,
  type HandDetectionFrame,
  type VirtualPointerState,
} from './types/landmarks';
import {
  DEFAULT_BRUSH_SETTINGS,
  DEFAULT_WORKSPACE_VIEW,
  type BrushSettings,
  type ToolType,
  type WorkspaceView,
} from './types/tools';

const INITIAL_POINTER_STATE: VirtualPointerState = {
  visible: false,
  screenX: 0,
  screenY: 0,
  pinchProgress: 0,
  pinchRatio: 0.8,
  isPinched: false,
  isInsideCanvas: false,
  blockedOutsidePinchEntry: false,
  state: 'IDLE',
  originZone: 'NONE',
  confidence: 0,
  fps: 0,
  handsCount: 0,
  isSimulated: false,
};

interface ActiveInteractionSession {
  source: 'mouse' | 'gesture';
  mode: 'draw-path' | 'draw-shape' | 'move-item' | 'pan-view';
  startCanvasX: number;
  startCanvasY: number;
  startScreenX: number;
  startScreenY: number;
  initialPanX: number;
  initialPanY: number;
  movingItemId?: string;
  baseDocBeforeMove?: DocumentState;
}

interface EphemeralTestStroke {
  id: string;
  item: DrawableItem;
  createdAt: number;
  opacityScale: number;
}

const TEST_INK_HOLD_MS = 1300;
const TEST_INK_TOTAL_MS = 2100;

export const App: React.FC = () => {
  // Document & History
  const [history, setHistory] = useState(() =>
    createHistoryStack(createInitialDocument(1280, 840))
  );
  const doc = history.present;

  // Tool, Brush & Viewport State
  const [activeTool, setActiveTool] = useState<ToolType>('brush');
  const [brush, setBrush] = useState<BrushSettings>(DEFAULT_BRUSH_SETTINGS);
  const [view, setView] = useState<WorkspaceView>(DEFAULT_WORKSPACE_VIEW);
  const [draftItem, setDraftItem] = useState<DrawableItem | null>(null);
  const [isMouseInsideCanvas, setIsMouseInsideCanvas] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  // Gesture, Camera & Non-Destructive Sandbox Test Mode State
  const [calibration, setCalibration] = useState<CalibrationConfig>(() =>
    loadCalibrationConfig()
  );
  const [pointer, setPointer] = useState<VirtualPointerState>(
    INITIAL_POINTER_STATE
  );
  const [latestFrame, setLatestFrame] = useState<HandDetectionFrame | null>(
    null
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [gesturePaused, setGesturePaused] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [ephemeralTestItems, setEphemeralTestItems] = useState<
    EphemeralTestStroke[]
  >([]);
  const [showPip, setShowPip] = useState(true);
  const [calibrationOpen, setCalibrationOpen] = useState(false);

  // Simulated Hand runs automatically when Test Mode is active without a live webcam
  const simulateHand = testMode && !cameraActive;

  // Refs for real-time RAF loop without stale closures
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedHistoryBeforeTestRef = useRef<HistoryStack | null>(null);

  const cameraManagerRef = useRef(new CameraManager());
  const handTrackerRef = useRef(new HandTrackerRunner());
  const stateMachineRef = useRef(new GestureStateMachine());
  const hitTesterRef = useRef(new SpatialUiHitTester());
  const stabilizerRef = useRef(new StrokeStabilizer());
  const sessionRef = useRef<ActiveInteractionSession | null>(null);
  const draftItemRef = useRef<DrawableItem | null>(null);

  // Simulated hand tracking state
  const simCursorRef = useRef({
    normX: 0.5,
    normY: 0.5,
    pinching: false,
    middlePan: false,
  });

  // Persist calibration (including mirrorX direction & thresholds)
  useEffect(() => {
    saveCalibrationConfig(calibration);
  }, [calibration]);

  // Live synced refs for gesture callbacks
  const latestStateRef = useRef({
    doc,
    history,
    activeTool,
    brush,
    view,
    calibration,
    pointer,
    gesturePaused,
    testMode,
    simulateHand,
    cameraActive,
  });
  latestStateRef.current = {
    doc,
    history,
    activeTool,
    brush,
    view,
    calibration,
    pointer,
    gesturePaused,
    testMode,
    simulateHand,
    cameraActive,
  };

  const setDraftSync = useCallback((next: DrawableItem | null) => {
    draftItemRef.current = next;
    setDraftItem(next);
  }, []);

  // Toggle Non-Destructive Sandbox Test Mode (freezes & restores real artwork canvas)
  const handleSetTestMode = useCallback(
    (enable: boolean) => {
      sessionRef.current = null;
      setDraftSync(null);
      setEphemeralTestItems([]);

      if (enable) {
        if (!savedHistoryBeforeTestRef.current) {
          savedHistoryBeforeTestRef.current = latestStateRef.current.history;
        }
        setGesturePaused(false);
        setTestMode(true);
      } else {
        if (savedHistoryBeforeTestRef.current) {
          setHistory(savedHistoryBeforeTestRef.current);
          savedHistoryBeforeTestRef.current = null;
        }
        if (!latestStateRef.current.cameraActive) {
          setPointer(INITIAL_POINTER_STATE);
          setLatestFrame(null);
        }
        setTestMode(false);
      }
    },
    [setDraftSync]
  );

  // Auto-dissolve ephemeral Test Mode strokes so test scribbles never stay on canvas
  useEffect(() => {
    if (ephemeralTestItems.length === 0) return;

    let rafId = 0;
    const stepFade = (now: number) => {
      setEphemeralTestItems((prev) => {
        const next: EphemeralTestStroke[] = [];
        for (const entry of prev) {
          const age = now - entry.createdAt;
          if (age >= TEST_INK_TOTAL_MS) continue;
          const opacityScale =
            age <= TEST_INK_HOLD_MS
              ? 1
              : Math.max(
                  0,
                  1 -
                    (age - TEST_INK_HOLD_MS) /
                      (TEST_INK_TOTAL_MS - TEST_INK_HOLD_MS)
                );
          next.push({ ...entry, opacityScale });
        }
        return next;
      });
      rafId = requestAnimationFrame(stepFade);
    };
    rafId = requestAnimationFrame(stepFade);
    return () => cancelAnimationFrame(rafId);
  }, [ephemeralTestItems.length]);

  // Render document + live draft stroke + ephemeral test overlay onto HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ephemeralEntries: EphemeralOverlayEntry[] = ephemeralTestItems.map(
      (e) => ({
        item: e.item,
        opacityScale: e.opacityScale,
      })
    );

    renderDocumentToCanvas(ctx, doc, {
      draftItem,
      isTestModeDraft: testMode,
      ephemeralItems: ephemeralEntries,
      showGrid: view.showGrid,
      gridSize: view.gridSize,
      showSelectionOverlay: activeTool === 'select' && !testMode,
    });
  }, [
    doc,
    draftItem,
    testMode,
    ephemeralTestItems,
    view.showGrid,
    view.gridSize,
    activeTool,
  ]);

  // Convert viewport client coordinates (screenX, screenY) -> Artboard coordinates (0..width, 0..height)
  const screenToCanvasCoords = useCallback(
    (screenX: number, screenY: number): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const curDoc = latestStateRef.current.doc;
      const scaleX = curDoc.width / rect.width;
      const scaleY = curDoc.height / rect.height;
      return {
        x: (screenX - rect.left) * scaleX,
        y: (screenY - rect.top) * scaleY,
      };
    },
    []
  );

  // Unified Canvas Action Start (invoked ONLY by mouse inside canvas OR Gesture DRAW_ACTIVE inside canvas)
  const beginCanvasInteraction = useCallback(
    (screenX: number, screenY: number, source: 'mouse' | 'gesture') => {
      const { doc: curDoc, activeTool: tool, brush: curBrush, view: curView } =
        latestStateRef.current;

      if (tool === 'hand' || (source === 'mouse' && spacePressed)) {
        sessionRef.current = {
          source,
          mode: 'pan-view',
          startCanvasX: 0,
          startCanvasY: 0,
          startScreenX: screenX,
          startScreenY: screenY,
          initialPanX: curView.panX,
          initialPanY: curView.panY,
        };
        return;
      }

      const pt = screenToCanvasCoords(screenX, screenY);
      if (!pt) return;

      // Eyedropper works even on locked layers
      if (tool === 'eyedropper') {
        const canvas = canvasRef.current;
        if (canvas) {
          const sampled = sampleHexColorFromCanvas(canvas, pt.x, pt.y);
          if (sampled) {
            setBrush((prev) => ({ ...prev, color: sampled }));
          }
        }
        return;
      }

      // Select / Move tool
      if (tool === 'select') {
        const hit = hitTestDocument(curDoc, pt.x, pt.y);
        if (hit) {
          const selectedDoc: DocumentState = {
            ...curDoc,
            activeLayerId: hit.layerId,
            selectedItemId: hit.item.id,
          };
          setHistory((h) => replacePresentWithoutHistory(h, selectedDoc));
          sessionRef.current = {
            source,
            mode: 'move-item',
            startCanvasX: pt.x,
            startCanvasY: pt.y,
            startScreenX: screenX,
            startScreenY: screenY,
            initialPanX: curView.panX,
            initialPanY: curView.panY,
            movingItemId: hit.item.id,
            baseDocBeforeMove: selectedDoc,
          };
        } else if (curDoc.selectedItemId !== null) {
          setHistory((h) =>
            replacePresentWithoutHistory(h, { ...curDoc, selectedItemId: null })
          );
        }
        return;
      }

      const activeLayer = getActiveLayer(curDoc);
      if (!activeLayer || activeLayer.locked || !activeLayer.visible) {
        return;
      }

      // Fill / Bucket tool
      if (tool === 'fill') {
        const targetShape = hitTestClosedShapeForFill(curDoc, pt.x, pt.y);

        // In Test Mode, render fill purely as ephemeral auto-fading test ink
        if (latestStateRef.current.testMode) {
          const bounds = targetShape
            ? {
                x: Math.min(targetShape.x1, targetShape.x2),
                y: Math.min(targetShape.y1, targetShape.y2),
                width: Math.abs(targetShape.x2 - targetShape.x1),
                height: Math.abs(targetShape.y2 - targetShape.y1),
              }
            : undefined;
          const ephemeralFill: DrawableItem = {
            id: createId('test_fill'),
            kind: 'fill',
            color: curBrush.color,
            opacity: curBrush.opacity,
            bounds,
          };
          setEphemeralTestItems((prev) => [
            ...prev,
            {
              id: ephemeralFill.id,
              item: ephemeralFill,
              createdAt: performance.now(),
              opacityScale: 1,
            },
          ]);
          return;
        }

        if (targetShape) {
          const updatedDoc: DocumentState = {
            ...curDoc,
            layers: curDoc.layers.map((l) =>
              l.id === activeLayer.id
                ? {
                    ...l,
                    items: l.items.map((it) =>
                      it.id === targetShape.id && it.kind === 'shape'
                        ? {
                            ...it,
                            fillEnabled: true,
                            fillColor: curBrush.color,
                          }
                        : it
                    ),
                  }
                : l
            ),
          };
          setHistory((h) => commitHistory(h, updatedDoc));
        } else {
          const fillItem: DrawableItem = {
            id: createId('fill'),
            kind: 'fill',
            color: curBrush.color,
            opacity: curBrush.opacity,
          };
          setHistory((h) =>
            commitHistory(h, appendItemToActiveLayer(curDoc, fillItem))
          );
        }
        return;
      }

      const snappedX = snapCoordinate(
        pt.x,
        curView.gridSize,
        curView.snapToGrid
      );
      const snappedY = snapCoordinate(
        pt.y,
        curView.gridSize,
        curView.snapToGrid
      );

      // Shape tools: Line, Rect, Ellipse
      if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
        const shapeDraft: DrawableItem = {
          id: createId('shape'),
          kind: 'shape',
          shape: tool,
          x1: snappedX,
          y1: snappedY,
          x2: snappedX,
          y2: snappedY,
          strokeColor: curBrush.color,
          strokeWidth: curBrush.size,
          fillEnabled: curBrush.fillShapes && tool !== 'line',
          fillColor: curBrush.color,
          opacity: curBrush.opacity,
        };
        sessionRef.current = {
          source,
          mode: 'draw-shape',
          startCanvasX: snappedX,
          startCanvasY: snappedY,
          startScreenX: screenX,
          startScreenY: screenY,
          initialPanX: curView.panX,
          initialPanY: curView.panY,
        };
        setDraftSync(shapeDraft);
        return;
      }

      // Freehand Path tools: Pen, Brush, Eraser
      stabilizerRef.current.reset();
      const firstPoint = stabilizerRef.current.process(
        snappedX,
        snappedY,
        curBrush.stabilizer,
        tool === 'brush' && curBrush.pressureSimulation,
        performance.now()
      );
      const pathDraft: DrawableItem = {
        id: createId('path'),
        kind: 'path',
        mode: tool === 'eraser' ? 'eraser' : tool === 'pen' ? 'pen' : 'brush',
        points: [firstPoint],
        color: curBrush.color,
        size: curBrush.size,
        opacity: curBrush.opacity,
        pressureSimulation: tool === 'brush' && curBrush.pressureSimulation,
      };
      sessionRef.current = {
        source,
        mode: 'draw-path',
        startCanvasX: snappedX,
        startCanvasY: snappedY,
        startScreenX: screenX,
        startScreenY: screenY,
        initialPanX: curView.panX,
        initialPanY: curView.panY,
      };
      setDraftSync(pathDraft);
    },
    [screenToCanvasCoords, setDraftSync, spacePressed]
  );

  const moveCanvasInteraction = useCallback(
    (screenX: number, screenY: number, source: 'mouse' | 'gesture') => {
      const session = sessionRef.current;
      if (!session || session.source !== source) return;

      const { brush: curBrush, view: curView } = latestStateRef.current;

      if (session.mode === 'pan-view') {
        const dx = screenX - session.startScreenX;
        const dy = screenY - session.startScreenY;
        setView((v) => ({
          ...v,
          panX: session.initialPanX + dx,
          panY: session.initialPanY + dy,
        }));
        return;
      }

      const pt = screenToCanvasCoords(screenX, screenY);
      if (!pt) return;

      if (
        session.mode === 'move-item' &&
        session.movingItemId &&
        session.baseDocBeforeMove
      ) {
        const dx = snapCoordinate(
          pt.x - session.startCanvasX,
          curView.gridSize,
          curView.snapToGrid
        );
        const dy = snapCoordinate(
          pt.y - session.startCanvasY,
          curView.gridSize,
          curView.snapToGrid
        );
        const base = session.baseDocBeforeMove;
        const movedDoc: DocumentState = {
          ...base,
          layers: base.layers.map((l) => ({
            ...l,
            items: l.items.map((it) =>
              it.id === session.movingItemId
                ? translateDrawableItem(it, dx, dy)
                : it
            ),
          })),
        };
        setHistory((h) => replacePresentWithoutHistory(h, movedDoc));
        return;
      }

      const currentDraft = draftItemRef.current;
      if (!currentDraft) return;

      if (session.mode === 'draw-shape' && currentDraft.kind === 'shape') {
        const snappedX = snapCoordinate(
          pt.x,
          curView.gridSize,
          curView.snapToGrid
        );
        const snappedY = snapCoordinate(
          pt.y,
          curView.gridSize,
          curView.snapToGrid
        );
        setDraftSync({
          ...currentDraft,
          x2: snappedX,
          y2: snappedY,
        });
        return;
      }

      if (session.mode === 'draw-path' && currentDraft.kind === 'path') {
        const rawX = curView.snapToGrid
          ? snapCoordinate(pt.x, curView.gridSize, true)
          : pt.x;
        const rawY = curView.snapToGrid
          ? snapCoordinate(pt.y, curView.gridSize, true)
          : pt.y;

        const stabilized = stabilizerRef.current.process(
          rawX,
          rawY,
          curBrush.stabilizer,
          currentDraft.pressureSimulation,
          performance.now()
        );
        setDraftSync({
          ...currentDraft,
          points: [...currentDraft.points, stabilized],
        });
      }
    },
    [screenToCanvasCoords, setDraftSync]
  );

  const endCanvasInteraction = useCallback(
    (screenX: number, screenY: number, source: 'mouse' | 'gesture') => {
      const session = sessionRef.current;
      if (!session || session.source !== source) return;
      sessionRef.current = null;

      if (session.mode === 'pan-view') {
        return;
      }

      if (session.mode === 'move-item' && session.baseDocBeforeMove) {
        const currentMoved = latestStateRef.current.doc;
        if (currentMoved !== session.baseDocBeforeMove) {
          // Push pre-move snapshot into history past and commit final moved doc
          setHistory((h) =>
            commitHistory(
              { ...h, present: session.baseDocBeforeMove! },
              currentMoved
            )
          );
        }
        return;
      }

      const currentDraft = draftItemRef.current;
      if (!currentDraft) return;

      let finalized: DrawableItem = currentDraft;
      if (currentDraft.kind === 'path') {
        const pt = screenToCanvasCoords(screenX, screenY);
        const pts = [...currentDraft.points];
        if (pt && pts.length > 1) {
          pts.push(
            stabilizerRef.current.flushEnd(
              pt.x,
              pt.y,
              currentDraft.pressureSimulation,
              performance.now()
            )
          );
        } else {
          stabilizerRef.current.reset();
        }
        finalized = {
          ...currentDraft,
          points: simplifyStrokePoints(pts, 0.9),
        };
      }

      setDraftSync(null);

      // Non-Destructive Sandbox Test Mode: route strokes to ephemeral auto-fading buffer instead of real canvas
      if (latestStateRef.current.testMode) {
        setEphemeralTestItems((prev) => [
          ...prev,
          {
            id: finalized.id,
            item: finalized,
            createdAt: performance.now(),
            opacityScale: 1,
          },
        ]);
        return;
      }

      setHistory((h) =>
        commitHistory(
          h,
          appendItemToActiveLayer(latestStateRef.current.doc, finalized)
        )
      );
    },
    [screenToCanvasCoords, setDraftSync]
  );

  // Camera Toggle Handler
  const handleToggleCamera = useCallback(async () => {
    if (cameraActive) {
      cameraManagerRef.current.stop();
      setCameraActive(false);
      setCameraError(null);
      if (!latestStateRef.current.testMode) {
        setPointer(INITIAL_POINTER_STATE);
        setLatestFrame(null);
      }
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return;

    setCameraLoading(true);
    setCameraError(null);

    const trackerOk = await handTrackerRef.current.initialize();
    if (!trackerOk) {
      const err = handTrackerRef.current.getStatus().error;
      setCameraError(err ?? 'Gagal memuat model MediaPipe HandLandmarker.');
      setCameraLoading(false);
      return;
    }

    const camStatus = await cameraManagerRef.current.start(videoEl);
    setCameraLoading(false);

    if (!camStatus.active) {
      setCameraError(camStatus.error);
      setCameraActive(false);
      return;
    }

    setGesturePaused(false);
    setCameraActive(true);
  }, [cameraActive]);

  // Cleanup camera & MediaPipe on unmount
  useEffect(() => {
    const cam = cameraManagerRef.current;
    const tracker = handTrackerRef.current;
    return () => {
      cam.stop();
      tracker.close();
    };
  }, []);

  // Spatial Gesture RAF Loop (runs when cameraActive OR simulateHand is enabled)
  useEffect(() => {
    if ((!cameraActive && !simulateHand) || gesturePaused) {
      hitTesterRef.current.clearHover();
      return;
    }

    let rafId = 0;

    const spatialCallbacks = {
      checkIsInsideCanvas: (sx: number, sy: number) =>
        hitTesterRef.current.isPointStrictlyInsideCanvas(
          sx,
          sy,
          canvasRef.current
        ),
      onUiHover: (sx: number, sy: number) => {
        hitTesterRef.current.updateHover(sx, sy);
      },
      onUiPinchStart: (sx: number, sy: number) => {
        hitTesterRef.current.handlePinchStart(sx, sy);
      },
      onUiPinchMove: (sx: number, sy: number) => {
        hitTesterRef.current.handlePinchMove(sx, sy);
      },
      onUiPinchEnd: () => {
        hitTesterRef.current.handlePinchEnd();
      },
      onCanvasDrawStart: (sx: number, sy: number) => {
        hitTesterRef.current.clearHover();
        beginCanvasInteraction(sx, sy, 'gesture');
      },
      onCanvasDrawMove: (sx: number, sy: number) => {
        moveCanvasInteraction(sx, sy, 'gesture');
      },
      onCanvasDrawEnd: (sx: number, sy: number) => {
        endCanvasInteraction(sx, sy, 'gesture');
      },
      onSpatialPanZoom: (dx: number, dy: number, scaleMult: number) => {
        setView((v) => ({
          ...v,
          panX: v.panX + dx,
          panY: v.panY + dy,
          zoom: Math.max(0.2, Math.min(4.0, v.zoom * scaleMult)),
        }));
      },
    };

    const tick = (now: number) => {
      const state = latestStateRef.current;
      let frame: HandDetectionFrame | null = null;

      if (state.simulateHand) {
        frame = buildSimulatedHandFrame({
          normX: simCursorRef.current.normX,
          normY: simCursorRef.current.normY,
          isPinching: simCursorRef.current.pinching,
          isMiddlePanPinching: simCursorRef.current.middlePan,
          mirrorX: state.calibration.mirrorX,
          timestamp: now,
        });
      } else if (state.cameraActive && videoRef.current) {
        frame = handTrackerRef.current.detectVideoFrame(videoRef.current, now);
      }

      if (frame) {
        setLatestFrame(frame);
        const nextPointer = stateMachineRef.current.processFrame(
          frame,
          window.innerWidth,
          window.innerHeight,
          state.calibration,
          spatialCallbacks,
          state.pointer
        );
        setPointer(nextPointer);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [
    cameraActive,
    simulateHand,
    gesturePaused,
    beginCanvasInteraction,
    moveCanvasInteraction,
    endCanvasInteraction,
  ]);

  // Simulated Hand mouse-move & pinch-key tracking + Studio Keyboard Shortcuts
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      simCursorRef.current.normX = Math.max(
        0,
        Math.min(1, e.clientX / Math.max(1, window.innerWidth))
      );
      simCursorRef.current.normY = Math.max(
        0,
        Math.min(1, e.clientY / Math.max(1, window.innerHeight))
      );
    };

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Simulated Hand Pinch Triggers: X or Alt; Spatial Pan Trigger: C
      if (latestStateRef.current.simulateHand && !isEditableTarget(e.target)) {
        if (e.key === 'x' || e.key === 'X' || e.key === 'Alt') {
          if (e.key === 'Alt') e.preventDefault();
          simCursorRef.current.pinching = true;
          return;
        }
        if (e.key === 'c' || e.key === 'C') {
          simCursorRef.current.middlePan = true;
          return;
        }
      }

      if (isEditableTarget(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      const ctrlOrCmd = e.ctrlKey || e.metaKey;
      if (ctrlOrCmd && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          setHistory((h) => redoHistory(h));
        } else {
          setHistory((h) => undoHistory(h));
        }
        return;
      }
      if (ctrlOrCmd && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        setHistory((h) => redoHistory(h));
        return;
      }

      // Delete currently selected item
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const curDoc = latestStateRef.current.doc;
        if (curDoc.selectedItemId) {
          const found = findItemById(curDoc, curDoc.selectedItemId);
          if (found && !found.layer.locked) {
            e.preventDefault();
            const nextDoc: DocumentState = {
              ...curDoc,
              selectedItemId: null,
              layers: curDoc.layers.map((l) =>
                l.id === found.layer.id
                  ? {
                      ...l,
                      items: l.items.filter(
                        (it) => it.id !== curDoc.selectedItemId
                      ),
                    }
                  : l
              ),
            };
            setHistory((h) => commitHistory(h, nextDoc));
          }
        }
        return;
      }

      // Bracket brush size shortcuts
      if (e.key === '[') {
        setBrush((b) => ({ ...b, size: Math.max(1, b.size - 2) }));
        return;
      }
      if (e.key === ']') {
        setBrush((b) => ({ ...b, size: Math.min(96, b.size + 2) }));
        return;
      }

      const toolMap: Record<string, ToolType> = {
        v: 'select',
        p: 'pen',
        b: 'brush',
        e: 'eraser',
        l: 'line',
        r: 'rect',
        o: 'ellipse',
        g: 'fill',
        i: 'eyedropper',
        h: 'hand',
      };
      const mapped = toolMap[e.key.toLowerCase()];
      if (mapped && !ctrlOrCmd) {
        setActiveTool(mapped);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'x' || e.key === 'X' || e.key === 'Alt') {
        simCursorRef.current.pinching = false;
      }
      if (e.key === 'c' || e.key === 'C') {
        simCursorRef.current.middlePan = false;
      }
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Fit artboard neatly inside center viewport
  const handleFitCanvas = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) {
      setView((v) => ({ ...v, zoom: 0.85, panX: 0, panY: 0 }));
      return;
    }
    const pad = 72;
    const scaleX = (vp.clientWidth - pad) / doc.width;
    const scaleY = (vp.clientHeight - pad) / doc.height;
    const fitZoom = Math.max(0.25, Math.min(1.5, Math.min(scaleX, scaleY)));
    setView((v) => ({
      ...v,
      zoom: Number(fitZoom.toFixed(2)),
      panX: 0,
      panY: 0,
    }));
  }, [doc.width, doc.height]);

  useEffect(() => {
    handleFitCanvas();
  }, [handleFitCanvas]);

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const imported = parseDocumentFromJson(reader.result);
        if (imported) {
          setHistory((h) => commitHistory(h, imported));
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Visual Artboard Border Ring based on spatial pointer / mouse zone & pinch-gate state
  const pointerActive = pointer.visible && !gesturePaused;
  const artboardBorderClass = (() => {
    if (pointerActive && pointer.blockedOutsidePinchEntry) {
      return 'ring-2 ring-rose-500 shadow-[0_0_32px_rgba(244,63,94,0.35)]';
    }
    if (pointerActive && pointer.state === 'DRAW_ACTIVE') {
      return 'ring-2 ring-sky-400 shadow-[0_0_36px_rgba(56,189,248,0.28)]';
    }
    if ((pointerActive && pointer.isInsideCanvas) || isMouseInsideCanvas) {
      return 'ring-1 ring-studio-accent/75 shadow-[0_24px_64px_rgba(0,0,0,0.65)]';
    }
    return 'ring-1 ring-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.6)]';
  })();

  const activeLayer = getActiveLayer(doc);

  return (
    <div className="h-screen w-screen flex flex-col bg-studio-bg text-studio-text overflow-hidden">
      {/* TOP EDITORIAL STUDIO BAR */}
      <header className="h-12 bg-studio-surface border-b border-studio-hairline px-3.5 flex items-center justify-between gap-3 z-20 shrink-0">
        {/* Left: Brand + Document Title + Live Spatial Zone Indicator */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-sm bg-studio-accent inline-block" />
            <span className="font-mono text-xs font-semibold tracking-widest uppercase">
              PINCHA
            </span>
          </div>

          <input
            type="text"
            value={doc.title}
            onChange={(e) =>
              setHistory((h) =>
                replacePresentWithoutHistory(h, {
                  ...doc,
                  title: e.target.value,
                })
              )
            }
            aria-label="Document Title"
            className="bg-transparent hover:bg-white/[0.04] focus:bg-studio-elevated px-2 py-1 rounded text-xs font-medium text-studio-text focus:outline-none w-36 truncate"
          />

          {/* Live Spatial Pinch-Gate Status Pill */}
          <div className="hidden xl:flex items-center">
            {pointerActive ? (
              pointer.blockedOutsidePinchEntry ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-rose-500/20 text-rose-300">
                  OUTSIDE PINCH LOCKED • LEPAS DULU
                </span>
              ) : pointer.isInsideCanvas ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-sky-500/15 text-sky-300">
                  CANVAS ZONE • PINCH TO DRAW
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/[0.06] text-studio-muted">
                  UI ZONE • PINCH TO CLICK
                </span>
              )
            ) : (
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/[0.04] text-studio-muted">
                MOUSE / TRACKPAD READY
              </span>
            )}
          </div>
        </div>

        {/* Center: Workspace Zoom, Grid, Snap, Clear */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setView((v) => ({
                ...v,
                zoom: Number(Math.max(0.2, v.zoom - 0.15).toFixed(2)),
              }))
            }
            title="Zoom Out"
            className="p-1.5 rounded-md text-studio-muted hover:text-studio-text hover:bg-white/[0.06]"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, zoom: 1, panX: 0, panY: 0 }))}
            title="Reset 100%"
            className="px-2 py-1 rounded-md text-[11px] font-mono text-studio-text hover:bg-white/[0.06] min-w-[52px]"
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() =>
              setView((v) => ({
                ...v,
                zoom: Number(Math.min(4.0, v.zoom + 0.15).toFixed(2)),
              }))
            }
            title="Zoom In"
            className="p-1.5 rounded-md text-studio-muted hover:text-studio-text hover:bg-white/[0.06]"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitCanvas}
            title="Fit Canvas to Viewport"
            className="p-1.5 rounded-md text-studio-muted hover:text-studio-text hover:bg-white/[0.06]"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-studio-hairline mx-1" />

          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, showGrid: !v.showGrid }))}
            title="Toggle Editorial Grid"
            className={`p-1.5 rounded-md transition-colors ${
              view.showGrid
                ? 'text-studio-accent bg-white/[0.07]'
                : 'text-studio-muted hover:text-studio-text'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setView((v) => ({ ...v, snapToGrid: !v.snapToGrid }))
            }
            title="Toggle Snap to Grid"
            className={`p-1.5 rounded-md transition-colors ${
              view.snapToGrid
                ? 'text-studio-accent bg-white/[0.07]'
                : 'text-studio-muted hover:text-studio-text'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setHistory((h) => commitHistory(h, clearEntireDocument(doc)))
            }
            title="Clear Unlocked Layers"
            className="p-1.5 rounded-md text-studio-muted hover:text-rose-400 hover:bg-rose-500/10"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Gesture Guardrails (Camera, Pause, Recalibrate, Test Mode) + Export I/O */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleCamera}
            disabled={cameraLoading}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              cameraActive
                ? 'bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30'
                : 'bg-studio-accent text-black hover:brightness-105'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-3.5 h-3.5" />
                <span>Stop Cam</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" />
                <span>{cameraLoading ? 'Loading...' : 'Webcam Gesture'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const nextPaused = !gesturePaused;
              if (nextPaused) {
                stateMachineRef.current.reset();
                hitTesterRef.current.clearHover();
              }
              setGesturePaused(nextPaused);
            }}
            title="Pause / Resume Gesture Tracking"
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
              gesturePaused
                ? 'bg-amber-400/20 text-amber-300'
                : 'bg-white/[0.06] text-studio-text hover:bg-white/[0.1]'
            }`}
          >
            {gesturePaused ? (
              <>
                <Play className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Resume</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Pause Gesture</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCalibrationOpen(true)}
            title="Recalibrate Pinch Distance & Hysteresis"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-white/[0.06] text-studio-text hover:bg-white/[0.1] transition-colors"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Recalibrate</span>
          </button>

          <button
            type="button"
            onClick={() => handleSetTestMode(!testMode)}
            title="Sandbox Test Mode: Uji gesture/pinch tanpa menyimpan coretan ke canvas asli"
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
              testMode
                ? 'bg-purple-500/25 text-purple-200 ring-1 ring-purple-400/50'
                : 'bg-white/[0.06] text-studio-muted hover:text-studio-text hover:bg-white/[0.1]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">
              {testMode ? 'Exit Test Mode' : 'Test Mode'}
            </span>
          </button>

          <div className="h-4 w-px bg-studio-hairline mx-0.5" />

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import Project JSON"
            className="p-1.5 rounded-md text-studio-muted hover:text-studio-text hover:bg-white/[0.06]"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              exportDocumentAsPng(
                savedHistoryBeforeTestRef.current?.present ?? doc
              )
            }
            title="Export PNG Raster"
            className="flex items-center gap-1 px-2 py-1.5 rounded-md text-xs bg-white/[0.06] hover:bg-white/[0.12] text-studio-text"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportDocumentAsSvg(
                savedHistoryBeforeTestRef.current?.present ?? doc
              )
            }
            title="Export Vector SVG"
            className="flex items-center gap-1 px-2 py-1.5 rounded-md text-xs bg-white/[0.06] hover:bg-white/[0.12] text-studio-text"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportDocumentAsJson(
                savedHistoryBeforeTestRef.current?.present ?? doc
              )
            }
            title="Export Project State JSON"
            className="p-1.5 rounded-md text-studio-muted hover:text-studio-text hover:bg-white/[0.06]"
          >
            <FileJson className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* MAIN STUDIO WORKSPACE */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Vertical Tool Rail */}
        <Toolbar
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          canUndo={history.past.length > 0}
          canRedo={history.future.length > 0}
          onUndo={() => setHistory((h) => undoHistory(h))}
          onRedo={() => setHistory((h) => redoHistory(h))}
        />

        {/* Center Canvas Viewport */}
        <main
          ref={viewportRef}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.08 : 0.92;
              setView((v) => ({
                ...v,
                zoom: Number(
                  Math.max(0.2, Math.min(4.0, v.zoom * factor)).toFixed(2)
                ),
              }));
            } else {
              setView((v) => ({
                ...v,
                panX: v.panX - e.deltaX,
                panY: v.panY - e.deltaY,
              }));
            }
          }}
          className="flex-1 relative overflow-hidden bg-studio-bg flex items-center justify-center"
        >
          {/* Subtle active layer lock warning banner */}
          {activeLayer && (activeLayer.locked || !activeLayer.visible) && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 text-xs font-mono pointer-events-none">
              Layer aktif ({activeLayer.name}) sedang{' '}
              {activeLayer.locked ? 'terkunci (Locked)' : 'tersembunyi (Hidden)'}
            </div>
          )}

          {/* Transformable Artboard Container */}
          <div
            style={{
              transform: `translate3d(${view.panX}px, ${view.panY}px, 0) scale(${view.zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative"
          >
            {/* Artboard Boundary Header Tag */}
            <div className="absolute -top-6 left-0 right-0 flex items-center justify-between text-[11px] font-mono text-studio-muted pointer-events-none select-none">
              <span>
                {doc.width} × {doc.height}px
              </span>
              <span className={testMode ? 'text-purple-300 font-semibold' : ''}>
                {pointerActive && pointer.blockedOutsidePinchEntry
                  ? 'PINCH GATE: BLOCKED (OUTSIDE ORIGIN)'
                  : testMode
                    ? 'SANDBOX TEST MODE • CORETAN TIDAK DISIMPAN'
                    : (pointerActive && pointer.isInsideCanvas) ||
                        isMouseInsideCanvas
                      ? 'ACTIVE CANVAS BOUNDS'
                      : 'ARTBOARD'}
              </span>
            </div>

            {/* LAYER 1: Hybrid Vector & Per-Layer Raster Canvas */}
            <canvas
              ref={canvasRef}
              width={doc.width}
              height={doc.height}
              onPointerEnter={() => setIsMouseInsideCanvas(true)}
              onPointerLeave={() => setIsMouseInsideCanvas(false)}
              onPointerDown={(e) => {
                // Middle mouse button pans viewport directly
                if (e.button === 1) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  sessionRef.current = {
                    source: 'mouse',
                    mode: 'pan-view',
                    startCanvasX: 0,
                    startCanvasY: 0,
                    startScreenX: e.clientX,
                    startScreenY: e.clientY,
                    initialPanX: view.panX,
                    initialPanY: view.panY,
                  };
                  return;
                }
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                beginCanvasInteraction(e.clientX, e.clientY, 'mouse');
              }}
              onPointerMove={(e) => {
                moveCanvasInteraction(e.clientX, e.clientY, 'mouse');
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                endCanvasInteraction(e.clientX, e.clientY, 'mouse');
              }}
              onPointerCancel={(e) => {
                endCanvasInteraction(e.clientX, e.clientY, 'mouse');
              }}
              className={`block rounded-sm transition-shadow duration-150 ${artboardBorderClass} ${
                activeTool === 'hand' || spacePressed
                  ? 'cursor-grab active:cursor-grabbing'
                  : activeTool === 'eyedropper' || activeTool === 'select'
                    ? 'cursor-pointer'
                    : 'cursor-crosshair'
              }`}
            />
          </div>
        </main>

        {/* Right Inspector & Layer Panel */}
        <aside
          aria-label="Inspector and Layers"
          className="w-72 bg-studio-surface border-l border-studio-hairline flex flex-col z-20 shrink-0"
        >
          <Inspector
            activeTool={activeTool}
            brush={brush}
            onChangeBrush={(patch) => setBrush((b) => ({ ...b, ...patch }))}
            artboardBg={doc.backgroundColor}
            onChangeArtboardBg={(hex) =>
              setHistory((h) =>
                commitHistory(h, { ...doc, backgroundColor: hex })
              )
            }
          />
          <LayerPanel
            layers={doc.layers}
            activeLayerId={doc.activeLayerId}
            onSelectLayer={(id) =>
              setHistory((h) =>
                replacePresentWithoutHistory(h, {
                  ...doc,
                  activeLayerId: id,
                })
              )
            }
            onAddLayer={() =>
              setHistory((h) => commitHistory(h, addLayerToDoc(doc)))
            }
            onRemoveLayer={(id) =>
              setHistory((h) => commitHistory(h, removeLayerFromDoc(doc, id)))
            }
            onToggleVisible={(id) =>
              setHistory((h) => commitHistory(h, toggleLayerVisibility(doc, id)))
            }
            onToggleLock={(id) =>
              setHistory((h) => commitHistory(h, toggleLayerLock(doc, id)))
            }
            onReorderLayer={(id, dir) =>
              setHistory((h) => commitHistory(h, reorderLayer(doc, id, dir)))
            }
            onChangeLayerOpacity={(id, opacity) =>
              setHistory((h) =>
                commitHistory(h, updateLayerOpacity(doc, id, opacity))
              )
            }
            onClearActiveLayer={() =>
              setHistory((h) => commitHistory(h, clearActiveLayer(doc)))
            }
          />
        </aside>
      </div>

      {/* LAYER 2: Spatial Gesture HUD, Virtual Pointer & Corner PiP Monitor */}
      <GestureHud
        videoRef={videoRef}
        pointer={pointer}
        latestFrame={latestFrame}
        cameraActive={cameraActive}
        cameraError={cameraError}
        gesturePaused={gesturePaused}
        testMode={testMode}
        simulateHand={simulateHand}
        ephemeralCount={ephemeralTestItems.length}
        showPip={showPip}
        mirrorX={calibration.mirrorX}
        brushSize={brush.size}
        zoom={view.zoom}
        onTogglePip={() => setShowPip((s) => !s)}
        onToggleMirror={() =>
          setCalibration((c) => ({ ...c, mirrorX: !c.mirrorX }))
        }
        onClearTestInk={() => setEphemeralTestItems([])}
        onExitTestMode={() => handleSetTestMode(false)}
      />

      {/* Interactive 2-Step Pinch Calibration Modal */}
      <CalibrationModal
        open={calibrationOpen}
        calibration={calibration}
        pointer={pointer}
        getLiveSample={() => stateMachineRef.current.getLatestCalibrationSample()}
        onChangeCalibration={(patch) =>
          setCalibration((c) => ({ ...c, ...patch }))
        }
        onClose={() => setCalibrationOpen(false)}
      />
    </div>
  );
};
