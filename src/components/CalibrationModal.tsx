import React, { useState } from 'react';
import { Check, RotateCcw, Sliders, X } from 'lucide-react';
import {
  DEFAULT_CALIBRATION,
  type CalibrationConfig,
  type VirtualPointerState,
} from '../types/landmarks';

interface CalibrationModalProps {
  open: boolean;
  calibration: CalibrationConfig;
  pointer: VirtualPointerState;
  getLiveSample: () => { rawDistance: number; palmScale: number; ratio: number };
  onChangeCalibration: (patch: Partial<CalibrationConfig>) => void;
  onClose: () => void;
}

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  open,
  calibration,
  pointer,
  getLiveSample,
  onChangeCalibration,
  onClose,
}) => {
  const [recordedOpenRatio, setRecordedOpenRatio] = useState<number | null>(null);
  const [recordedPinchRatio, setRecordedPinchRatio] = useState<number | null>(null);

  if (!open) return null;

  const handleCaptureOpen = () => {
    const sample = getLiveSample();
    const safeOpen = Math.max(0.42, sample.ratio);
    setRecordedOpenRatio(safeOpen);
    onChangeCalibration({
      referenceOpenDistance: Number(sample.rawDistance.toFixed(4)),
    });
  };

  const handleCapturePinch = () => {
    const sample = getLiveSample();
    const safePinch = Math.max(0.12, Math.min(0.65, sample.ratio));
    setRecordedPinchRatio(safePinch);

    const openRef = recordedOpenRatio ?? Math.max(0.75, safePinch * 2.4);
    const span = Math.max(0.18, openRef - safePinch);
    // Enter threshold slightly above tight pinch; exit threshold adds hysteresis margin
    const nextEnter = Number(Math.min(0.58, safePinch + span * 0.24).toFixed(2));
    const nextExit = Number(Math.min(0.78, nextEnter + Math.max(0.11, span * 0.22)).toFixed(2));

    onChangeCalibration({
      referencePinchDistance: Number(sample.rawDistance.toFixed(4)),
      pinchEnterRatio: nextEnter,
      pinchExitRatio: nextExit,
    });
  };

  const handleReset = () => {
    setRecordedOpenRatio(null);
    setRecordedPinchRatio(null);
    onChangeCalibration({ ...DEFAULT_CALIBRATION });
  };

  const liveRatio = pointer.visible ? pointer.pinchRatio : getLiveSample().ratio;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pinch Calibration"
      className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-studio-surface rounded-2xl shadow-2xl ring-1 ring-white/10 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-studio-hairline">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-studio-accent" />
            <h2 className="text-sm font-semibold text-studio-text">
              Kalibrasi Pinch & Filter Tangan
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-studio-muted hover:text-studio-text hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Live Pinch Distance Gauge */}
          <div className="p-3.5 rounded-xl bg-studio-elevated space-y-2">
            <div className="flex items-center justify-between font-mono">
              <span className="text-studio-muted">Live Thumb–Index Ratio</span>
              <span
                className={
                  pointer.isPinched
                    ? 'text-sky-400 font-semibold'
                    : 'text-studio-accent font-semibold'
                }
              >
                {liveRatio.toFixed(2)} {pointer.isPinched ? '(PINCHED)' : '(OPEN)'}
              </span>
            </div>
            <div className="relative h-2.5 rounded-full bg-black/50 overflow-hidden">
              {/* Enter threshold marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-sky-400 z-10"
                style={{ left: `${Math.min(100, calibration.pinchEnterRatio * 100)}%` }}
                title="Enter Threshold"
              />
              {/* Exit hysteresis marker */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-amber-400 z-10"
                style={{ left: `${Math.min(100, calibration.pinchExitRatio * 100)}%` }}
                title="Exit Threshold (Hysteresis)"
              />
              <div
                className={`h-full transition-all duration-75 ${
                  pointer.isPinched ? 'bg-sky-400' : 'bg-studio-accent'
                }`}
                style={{ width: `${Math.min(100, liveRatio * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-mono text-studio-muted">
              <span>0.00 (Rapat)</span>
              <span className="text-sky-400">
                Enter ≤ {calibration.pinchEnterRatio.toFixed(2)}
              </span>
              <span className="text-amber-400">
                Exit ≥ {calibration.pinchExitRatio.toFixed(2)}
              </span>
              <span>1.00 (Lebar)</span>
            </div>
          </div>

          {/* 2-Step Guided Capture */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCaptureOpen}
              className="p-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-left space-y-1 transition-colors"
            >
              <div className="font-mono text-[10px] text-studio-accent uppercase">
                Langkah 1
              </div>
              <div className="font-medium text-studio-text">
                Rekam Jari Terbuka
              </div>
              <div className="text-[11px] text-studio-muted">
                {recordedOpenRatio !== null
                  ? `Terekam: ${recordedOpenRatio.toFixed(2)}`
                  : 'Buka telunjuk & jempol lalu klik'}
              </div>
            </button>

            <button
              type="button"
              onClick={handleCapturePinch}
              className="p-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-left space-y-1 transition-colors"
            >
              <div className="font-mono text-[10px] text-sky-400 uppercase">
                Langkah 2
              </div>
              <div className="font-medium text-studio-text">
                Rekam Posisi Cubit
              </div>
              <div className="text-[11px] text-studio-muted">
                {recordedPinchRatio !== null
                  ? `Terekam: ${recordedPinchRatio.toFixed(2)}`
                  : 'Tempelkan telunjuk & jempol lalu klik'}
              </div>
            </button>
          </div>

          {/* Manual Threshold & Smoothing Sliders */}
          <div className="space-y-3 pt-1">
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-studio-muted">Pinch Enter Threshold</span>
                <span className="font-mono">{calibration.pinchEnterRatio.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.16}
                max={0.58}
                step={0.01}
                value={calibration.pinchEnterRatio}
                onChange={(e) => {
                  const enter = Number(e.target.value);
                  const exit = Math.max(enter + 0.09, calibration.pinchExitRatio);
                  onChangeCalibration({
                    pinchEnterRatio: enter,
                    pinchExitRatio: Number(exit.toFixed(2)),
                  });
                }}
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-studio-muted">Hysteresis Release Threshold</span>
                <span className="font-mono">{calibration.pinchExitRatio.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={Number((calibration.pinchEnterRatio + 0.08).toFixed(2))}
                max={0.82}
                step={0.01}
                value={calibration.pinchExitRatio}
                onChange={(e) =>
                  onChangeCalibration({ pinchExitRatio: Number(e.target.value) })
                }
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-studio-muted">
                  Responsivitas Filter (EMA / One-Euro)
                </span>
                <span className="font-mono">
                  {Math.round(calibration.pointerSmoothing * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={12}
                max={85}
                step={1}
                value={Math.round(calibration.pointerSmoothing * 100)}
                onChange={(e) =>
                  onChangeCalibration({
                    pointerSmoothing: Number(e.target.value) / 100,
                  })
                }
                className="w-full studio-slider"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <div>
                <div className="text-studio-text font-medium">
                  Arah Horizontal Kamera (Flip X)
                </div>
                <div className="text-[10px] text-studio-muted">
                  Ubah jika gerakan tangan kanan/kiri terasa terbalik
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeCalibration({
                    mirrorX: !calibration.mirrorX,
                  })
                }
                className={`px-3 py-1 rounded-md font-mono text-[11px] transition-colors ${
                  calibration.mirrorX
                    ? 'bg-sky-400 text-black font-semibold'
                    : 'bg-studio-elevated text-studio-text ring-1 ring-white/15'
                }`}
              >
                {calibration.mirrorX ? 'FLIPPED (1 - X)' : 'DIRECT (NATURAL)'}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-studio-muted">
                Gesture Spatial Pan & Two-Hand Zoom
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeCalibration({
                    enableSpatialPanZoom: !calibration.enableSpatialPanZoom,
                  })
                }
                className={`px-3 py-1 rounded-md font-mono text-[11px] transition-colors ${
                  calibration.enableSpatialPanZoom
                    ? 'bg-studio-accent text-black font-semibold'
                    : 'bg-studio-elevated text-studio-muted'
                }`}
              >
                {calibration.enableSpatialPanZoom ? 'ENABLED' : 'DISABLED'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 bg-studio-elevated/60 border-t border-studio-hairline">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-studio-muted hover:text-studio-text hover:bg-white/5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-studio-accent text-black text-xs font-semibold hover:brightness-105"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Simpan & Tutup</span>
          </button>
        </div>
      </div>
    </div>
  );
};
