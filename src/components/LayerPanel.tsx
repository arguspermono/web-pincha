import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eraser,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { Layer } from '../types/document';

interface LayerPanelProps {
  layers: Layer[];
  activeLayerId: string;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onRemoveLayer: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onReorderLayer: (id: string, dir: 'up' | 'down') => void;
  onChangeLayerOpacity: (id: string, opacity: number) => void;
  onClearActiveLayer: () => void;
}

export const LayerPanel: React.FC<LayerPanelProps> = ({
  layers,
  activeLayerId,
  onSelectLayer,
  onAddLayer,
  onRemoveLayer,
  onToggleVisible,
  onToggleLock,
  onReorderLayer,
  onChangeLayerOpacity,
  onClearActiveLayer,
}) => {
  // Visual stack order: top layer rendered first
  const visualLayers = [...layers].reverse();
  const activeLayer = layers.find((l) => l.id === activeLayerId);

  return (
    <section className="flex-1 flex flex-col min-h-0 p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] font-mono uppercase tracking-wider text-studio-muted">
          Layers ({layers.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClearActiveLayer}
            title="Clear Active Layer"
            className="p-1.5 rounded-md text-studio-muted hover:text-studio-text hover:bg-white/[0.06] transition-colors"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onAddLayer}
            title="Add New Layer"
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-studio-text transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>
      </div>

      {activeLayer && (
        <div className="mb-3 space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-studio-muted">Layer Opacity</span>
            <span className="font-mono text-studio-text">
              {Math.round(activeLayer.opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            step={1}
            value={Math.round(activeLayer.opacity * 100)}
            onChange={(e) =>
              onChangeLayerOpacity(activeLayer.id, Number(e.target.value) / 100)
            }
            className="w-full studio-slider"
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
        {visualLayers.map((layer) => {
          const isActive = layer.id === activeLayerId;
          const rawIdx = layers.findIndex((l) => l.id === layer.id);
          const canMoveUp = rawIdx < layers.length - 1;
          const canMoveDown = rawIdx > 0;

          return (
            <div
              key={layer.id}
              data-spatial-interactive="true"
              onClick={() => onSelectLayer(layer.id)}
              className={`group flex items-center justify-between px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? 'bg-white/[0.09] text-studio-text'
                  : 'text-studio-muted hover:bg-white/[0.04] hover:text-studio-text'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleVisible(layer.id);
                  }}
                  title={layer.visible ? 'Hide Layer' : 'Show Layer'}
                  className="p-1 rounded hover:bg-white/10 text-studio-muted hover:text-studio-text"
                >
                  {layer.visible ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 opacity-50" />
                  )}
                </button>
                <div className="truncate">
                  <div className="text-xs font-medium truncate flex items-center gap-1.5">
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-studio-accent shrink-0" />
                    )}
                    <span className="truncate">{layer.name}</span>
                  </div>
                  <div className="text-[10px] font-mono text-studio-muted/75">
                    {layer.items.length} paths
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLock(layer.id);
                  }}
                  title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                  className={`p-1 rounded hover:bg-white/10 ${
                    layer.locked ? 'text-amber-400' : 'text-studio-muted'
                  }`}
                >
                  {layer.locked ? (
                    <Lock className="w-3 h-3" />
                  ) : (
                    <Unlock className="w-3 h-3 opacity-60" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={(e) => {
                    e.stopPropagation();
                    onReorderLayer(layer.id, 'up');
                  }}
                  title="Move Layer Up"
                  className="p-1 rounded hover:bg-white/10 disabled:opacity-20"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    onReorderLayer(layer.id, 'down');
                  }}
                  title="Move Layer Down"
                  className="p-1 rounded hover:bg-white/10 disabled:opacity-20"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={layers.length <= 1}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveLayer(layer.id);
                  }}
                  title="Delete Layer"
                  className="p-1 rounded hover:bg-rose-500/20 hover:text-rose-400 disabled:opacity-20"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
