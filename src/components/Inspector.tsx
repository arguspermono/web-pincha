import React, { useState } from 'react';
import { STUDIO_SWATCHES, type BrushSettings, type ToolType } from '../types/tools';

interface InspectorProps {
  activeTool: ToolType;
  brush: BrushSettings;
  onChangeBrush: (patch: Partial<BrushSettings>) => void;
  artboardBg: string;
  onChangeArtboardBg: (hex: string) => void;
}

export const Inspector: React.FC<InspectorProps> = ({
  activeTool,
  brush,
  onChangeBrush,
  artboardBg,
  onChangeArtboardBg,
}) => {
  const [hexDraft, setHexDraft] = useState(brush.color);

  React.useEffect(() => {
    setHexDraft(brush.color);
  }, [brush.color]);

  const handleHexCommit = (raw: string) => {
    setHexDraft(raw);
    const cleaned = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
      onChangeBrush({ color: cleaned.toLowerCase() });
    }
  };

  const isShapeTool = activeTool === 'rect' || activeTool === 'ellipse';

  return (
    <section className="p-4 border-b border-studio-hairline space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono uppercase tracking-wider text-studio-muted">
          Stroke & Color
        </span>
        <span className="text-[11px] font-mono text-studio-accent uppercase">
          {activeTool}
        </span>
      </div>

      {/* Active color + hex input */}
      <div className="flex items-center gap-2.5">
        <label
          className="relative w-9 h-9 rounded-lg overflow-hidden shrink-0 cursor-pointer ring-1 ring-white/15"
          title="Pilih warna bebas"
        >
          <span
            className="block w-full h-full"
            style={{ backgroundColor: brush.color }}
          />
          <input
            type="color"
            value={brush.color}
            onChange={(e) => onChangeBrush({ color: e.target.value })}
            className="sr-only"
          />
        </label>
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => handleHexCommit(e.target.value)}
          maxLength={7}
          aria-label="Hex Color"
          className="w-full bg-studio-elevated px-2.5 py-1.5 rounded-md text-xs font-mono text-studio-text focus:outline-none focus:ring-1 focus:ring-studio-accent/60"
        />
      </div>

      {/* Editorial color swatches (pinch-friendly targets) */}
      <div className="grid grid-cols-6 gap-1.5">
        {STUDIO_SWATCHES.map((hex) => {
          const selected = brush.color.toLowerCase() === hex.toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              onClick={() => onChangeBrush({ color: hex })}
              title={`Swatch ${hex}`}
              className={`h-7 rounded-md transition-transform ${
                selected
                  ? 'ring-2 ring-studio-accent scale-105'
                  : 'ring-1 ring-white/10 hover:scale-105'
              }`}
              style={{ backgroundColor: hex }}
            />
          );
        })}
      </div>

      {/* Size slider */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-studio-muted">Size</span>
          <span className="font-mono text-studio-text">{brush.size}px</span>
        </div>
        <input
          type="range"
          min={1}
          max={96}
          step={1}
          value={brush.size}
          onChange={(e) => onChangeBrush({ size: Number(e.target.value) })}
          className="w-full studio-slider"
        />
      </div>

      {/* Opacity slider */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-studio-muted">Opacity</span>
          <span className="font-mono text-studio-text">
            {Math.round(brush.opacity * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={5}
          max={100}
          step={1}
          value={Math.round(brush.opacity * 100)}
          onChange={(e) => onChangeBrush({ opacity: Number(e.target.value) / 100 })}
          className="w-full studio-slider"
        />
      </div>

      {/* Stabilizer / StreamLine */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-studio-muted">Stabilizer</span>
          <span className="font-mono text-studio-text">{brush.stabilizer}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={95}
          step={1}
          value={brush.stabilizer}
          onChange={(e) => onChangeBrush({ stabilizer: Number(e.target.value) })}
          className="w-full studio-slider"
        />
      </div>

      {/* Toggles: Velocity Pressure & Shape Fill */}
      <div className="flex items-center justify-between pt-1 gap-2">
        <button
          type="button"
          onClick={() =>
            onChangeBrush({ pressureSimulation: !brush.pressureSimulation })
          }
          className={`flex-1 py-1.5 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
            brush.pressureSimulation
              ? 'bg-white/10 text-studio-text'
              : 'bg-studio-elevated text-studio-muted hover:text-studio-text'
          }`}
        >
          {brush.pressureSimulation ? 'Dynamics: ON' : 'Dynamics: OFF'}
        </button>

        {isShapeTool && (
          <button
            type="button"
            onClick={() =>
              onChangeBrush({
                fillShapes: !brush.fillShapes,
                fillColor: brush.color,
              })
            }
            className={`flex-1 py-1.5 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
              brush.fillShapes
                ? 'bg-studio-accent/20 text-studio-accent'
                : 'bg-studio-elevated text-studio-muted hover:text-studio-text'
            }`}
          >
            {brush.fillShapes ? 'Fill Shape: ON' : 'Fill Shape: OFF'}
          </button>
        )}
      </div>

      {/* Paper backdrop quick switcher */}
      <div className="flex items-center justify-between pt-1 text-xs">
        <span className="text-studio-muted">Paper Tone</span>
        <div className="flex items-center gap-1.5">
          {['#f8f8f6', '#ffffff', '#efe9dc', '#181a20'].map((paper) => (
            <button
              key={paper}
              type="button"
              onClick={() => onChangeArtboardBg(paper)}
              title={`Paper ${paper}`}
              className={`w-5 h-5 rounded-full ${
                artboardBg.toLowerCase() === paper
                  ? 'ring-2 ring-studio-accent'
                  : 'ring-1 ring-white/20'
              }`}
              style={{ backgroundColor: paper }}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
