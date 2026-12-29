import React, { useEffect, useRef } from 'react';
import { Camera, Eye, EyeOff, FlipHorizontal2, Sparkles } from 'lucide-react';
import {
  HAND_LANDMARK_INDICES,
  type HandDetectionFrame,
  type VirtualPointerState,
} from '../types/landmarks';

interface GestureHudProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  pointer: VirtualPointerState;
  latestFrame: HandDetectionFrame | null;
  cameraActive: boolean;
  cameraError: string | null;
  gesturePaused: boolean;
  testMode: boolean;
  simulateHand: boolean;
  ephemeralCount: number;
  showPip: boolean;
  mirrorX: boolean;
  brushSize: number;
  zoom: number;
  onTogglePip: () => void;
  onToggleMirror: () => void;
  onClearTestInk: () => void;
  onExitTestMode: () => void;
}

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export const GestureHud: React.FC<GestureHudProps> = ({
  videoRef,
  pointer,
  latestFrame,
  cameraActive,
  cameraError,
  gesturePaused,
  testMode,
  simulateHand,
  ephemeralCount,
  showPip,
  mirrorX,
  brushSize,
  zoom,
  onTogglePip,
  onToggleMirror,
  onClearTestInk,
  onExitTestMode,
}) => {
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Draw live 21-point hand skeleton & thumb-index pinch vector on PiP overlay
  useEffect(() => {
    const canvas = skeletonCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!latestFrame || latestFrame.hands.length === 0) return;

    for (const hand of latestFrame.hands) {
      if (hand.length < 21) continue;
      const mapX = (nx: number) => (mirrorX ? (1 - nx) * w : nx * w);
      const mapY = (ny: number) => ny * h;

      // Bones
      ctx.strokeStyle = 'rgba(236, 238, 242, 0.55)';
      ctx.lineWidth = 1.5;
      for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
        const a = hand[aIdx];
        const b = hand[bIdx];
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(mapX(a.x), mapY(a.y));
        ctx.lineTo(mapX(b.x), mapY(b.y));
        ctx.stroke();
      }

      // Pinch connector between Thumb Tip (4) and Index Tip (8)
      const thumb = hand[HAND_LANDMARK_INDICES.THUMB_TIP];
      const index = hand[HAND_LANDMARK_INDICES.INDEX_TIP];
      if (thumb && index) {
        ctx.strokeStyle = pointer.isPinched ? '#38bdf8' : '#e2ff54';
        ctx.lineWidth = pointer.isPinched ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(mapX(thumb.x), mapY(thumb.y));
        ctx.lineTo(mapX(index.x), mapY(index.y));
        ctx.stroke();
      }

      // Landmarks
      for (let i = 0; i < hand.length; i++) {
        const lm = hand[i];
        if (!lm) continue;
        const isKeyTip =
          i === HAND_LANDMARK_INDICES.INDEX_TIP ||
          i === HAND_LANDMARK_INDICES.THUMB_TIP;
        ctx.fillStyle = isKeyTip
          ? pointer.isPinched
            ? '#38bdf8'
            : '#e2ff54'
          : 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(mapX(lm.x), mapY(lm.y), isKeyTip ? 3.5 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [latestFrame, mirrorX, pointer.isPinched]);

  // Compute pointer visuals based on state machine
  const stateAccent = (() => {
    if (pointer.blockedOutsidePinchEntry) {
      return {
        color: '#f43f5e',
        label: 'GATE LOCKED • RELEASE PINCH',
        bg: 'bg-rose-500/90 text-white',
      };
    }
    switch (pointer.state) {
      case 'DRAW_ACTIVE':
        return {
          color: '#38bdf8',
          label: 'DRAW_ACTIVE',
          bg: 'bg-sky-400 text-black',
        };
      case 'PINCH_UI':
        return {
          color: '#e2ff54',
          label: 'PINCH_UI (CLICK)',
          bg: 'bg-studio-accent text-black',
        };
      case 'PAN_ZOOM':
        return {
          color: '#c084fc',
          label: 'PAN_ZOOM',
          bg: 'bg-purple-400 text-black',
        };
      case 'HOVER_UI':
        return {
          color: '#eceef2',
          label: 'HOVER_UI',
          bg: 'bg-studio-elevated/95 text-studio-text ring-1 ring-white/15',
        };
      case 'IDLE':
      default:
        return {
          color: '#e2ff54',
          label: pointer.isInsideCanvas ? 'IDLE • CANVAS READY' : 'IDLE',
          bg: 'bg-studio-elevated/95 text-studio-accent ring-1 ring-studio-accent/35',
        };
    }
  })();

  const outerRadius = 22 - pointer.pinchProgress * 10; // 22px -> 12px on pinch
  const circumference = 2 * Math.PI * 18;
  const dashOffset = circumference * (1 - pointer.pinchProgress);
  const scaledBrushRadius = Math.max(3, (brushSize * zoom) / 2);

  return (
    <>
      {/* Corner Webcam Picture-in-Picture (PiP) Monitor */}
      <div className="fixed bottom-4 left-[70px] z-30 select-none">
        {/* Always keep <video> mounted in DOM so MediaPipe stream continues when PiP is collapsed */}
        <div
          className={`bg-studio-surface/95 backdrop-blur-md rounded-xl overflow-hidden shadow-2xl ring-1 ring-white/10 transition-all ${
            showPip ? 'w-56' : 'w-auto'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 bg-studio-elevated/80 text-[11px]">
            <div className="flex items-center gap-1.5 font-mono">
              <span
                className={`w-2 h-2 rounded-full ${
                  gesturePaused
                    ? 'bg-amber-400'
                    : simulateHand
                      ? 'bg-purple-400 animate-pulse'
                      : cameraActive
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-zinc-500'
                }`}
              />
              <span className="text-studio-text font-medium">
                {simulateHand
                  ? 'SIM-HAND'
                  : cameraActive
                    ? `${pointer.fps} FPS`
                    : 'CAM OFF'}
              </span>
              {(cameraActive || simulateHand) && pointer.visible && (
                <span className="text-studio-muted">
                  {Math.round(pointer.confidence * 100)}%
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleMirror}
                title="Balik arah horizontal kanan/kiri (Flip X)"
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono transition-colors ${
                  mirrorX
                    ? 'text-black bg-studio-accent font-semibold'
                    : 'text-studio-muted hover:text-studio-text bg-white/[0.06]'
                }`}
              >
                <FlipHorizontal2 className="w-3 h-3" />
                <span>Flip X</span>
              </button>
              <button
                type="button"
                onClick={onTogglePip}
                title={showPip ? 'Hide Camera Preview' : 'Show Camera Preview'}
                className="p-1 rounded text-studio-muted hover:text-studio-text transition-colors"
              >
                {showPip ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Video + Skeleton body */}
          <div
            className={
              showPip
                ? 'relative w-56 h-40 bg-black flex items-center justify-center'
                : 'sr-only'
            }
          >
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${
                mirrorX ? '-scale-x-100' : ''
              } ${cameraActive ? 'opacity-85' : 'opacity-0'}`}
            />
            <canvas
              ref={skeletonCanvasRef}
              width={224}
              height={160}
              className="absolute inset-0 w-full h-full pointer-events-none"
            />

            {!cameraActive && !simulateHand && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 gap-1">
                <Camera className="w-5 h-5 text-studio-muted" />
                <span className="text-[11px] text-studio-muted leading-tight">
                  {cameraError ?? 'Aktifkan kamera atau Test Mode di bar atas'}
                </span>
              </div>
            )}

            {simulateHand && !cameraActive && (
              <div className="absolute bottom-2 inset-x-2 text-center">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px] font-mono">
                  <Sparkles className="w-3 h-3" /> Virtual Hand Skeleton
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Non-Destructive Sandbox Test Mode HUD Banner */}
      {testMode && !gesturePaused && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30">
          <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-studio-elevated/95 backdrop-blur text-[11px] font-mono text-studio-text ring-1 ring-purple-400/50 shadow-lg">
            <span className="px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200 font-semibold">
              SANDBOX TEST MODE
            </span>
            <span className="text-studio-muted">
              Coretan uji memudar otomatis &amp; tidak disimpan ke canvas
            </span>
            {simulateHand && (
              <span className="hidden lg:inline text-studio-text">
                • Tahan{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-studio-accent">
                  X
                </kbd>
                /
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-studio-accent">
                  Alt
                </kbd>{' '}
                = Pinch •{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-purple-300">
                  C
                </kbd>{' '}
                = Pan
              </span>
            )}
            {ephemeralCount > 0 && (
              <button
                type="button"
                onClick={onClearTestInk}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] text-purple-200 transition-colors"
              >
                Clear Ink
              </button>
            )}
            <button
              type="button"
              onClick={onExitTestMode}
              className="px-2 py-0.5 rounded bg-purple-400 text-black font-semibold hover:brightness-105 text-[10px] transition-all"
            >
              Exit Test
            </button>
          </div>
        </div>
      )}

      {/* LAYER 2: Virtual Spatial Pointer Overlay (pointer-events-none) */}
      {pointer.visible && !gesturePaused && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-50 overflow-hidden"
        >
          <div
            className="absolute top-0 left-0 will-change-transform"
            style={{
              transform: `translate3d(${pointer.screenX}px, ${pointer.screenY}px, 0)`,
            }}
          >
            {/* Brush size preview halo when hovering or drawing inside canvas */}
            {pointer.isInsideCanvas && !pointer.blockedOutsidePinchEntry && (
              <div
                className="absolute rounded-full border border-sky-400/40 -translate-x-1/2 -translate-y-1/2 transition-all duration-75"
                style={{
                  width: `${scaledBrushRadius * 2}px`,
                  height: `${scaledBrushRadius * 2}px`,
                }}
              />
            )}

            {/* Outer dynamic pinch ring + SVG progress meter */}
            <svg
              width="52"
              height="52"
              viewBox="0 0 52 52"
              className="-translate-x-1/2 -translate-y-1/2 overflow-visible"
            >
              <circle
                cx="26"
                cy="26"
                r={outerRadius}
                fill={
                  pointer.isPinched
                    ? `${stateAccent.color}22`
                    : 'rgba(12, 13, 15, 0.28)'
                }
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1.25"
              />
              <circle
                cx="26"
                cy="26"
                r="18"
                fill="none"
                stroke={stateAccent.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 26 26)"
              />
              {/* Center precision dot */}
              <circle
                cx="26"
                cy="26"
                r={pointer.isPinched ? 4.2 : 2.8}
                fill={stateAccent.color}
              />
            </svg>

            {/* Floating Mode & Pinch Telemetry Tag */}
            <div className="absolute left-5 top-3 flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold tracking-tight shadow-md ${stateAccent.bg}`}
              >
                {stateAccent.label}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-studio-muted">
                d:{pointer.pinchRatio.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
