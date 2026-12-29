import React from 'react';
import {
  Brush,
  Circle,
  Eraser,
  Hand,
  Minus,
  MousePointer2,
  PaintBucket,
  PenTool,
  Pipette,
  Redo2,
  Square,
  Undo2,
} from 'lucide-react';
import type { ToolType } from '../types/tools';

interface ToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

interface ToolDef {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select & Move', shortcut: 'V', icon: <MousePointer2 className="w-4 h-4" /> },
  { id: 'pen', label: 'Vector Pen', shortcut: 'P', icon: <PenTool className="w-4 h-4" /> },
  { id: 'brush', label: 'Pressure Brush', shortcut: 'B', icon: <Brush className="w-4 h-4" /> },
  { id: 'eraser', label: 'Layer Eraser', shortcut: 'E', icon: <Eraser className="w-4 h-4" /> },
  { id: 'line', label: 'Line Segment', shortcut: 'L', icon: <Minus className="w-4 h-4 -rotate-45" /> },
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: <Square className="w-4 h-4" /> },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: <Circle className="w-4 h-4" /> },
  { id: 'fill', label: 'Fill Region / Layer', shortcut: 'G', icon: <PaintBucket className="w-4 h-4" /> },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', icon: <Pipette className="w-4 h-4" /> },
  { id: 'hand', label: 'Pan Canvas', shortcut: 'H', icon: <Hand className="w-4 h-4" /> },
];

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTool,
  onSelectTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  return (
    <aside
      aria-label="Drawing Tools"
      className="w-14 bg-studio-surface border-r border-studio-hairline flex flex-col items-center py-3 justify-between z-20 shrink-0"
    >
      <div className="flex flex-col items-center gap-1 w-full px-1.5">
        {TOOLS.map((tool) => {
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              title={`${tool.label} (${tool.shortcut})`}
              className={`group relative w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                isActive
                  ? 'bg-studio-accent text-black shadow-sm'
                  : 'text-studio-muted hover:text-studio-text hover:bg-white/[0.05]'
              }`}
            >
              {tool.icon}
              <span
                className={`absolute bottom-0.5 right-1 text-[9px] font-mono leading-none ${
                  isActive ? 'text-black/70 font-semibold' : 'text-studio-muted/60'
                }`}
              >
                {tool.shortcut}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-1 w-full px-1.5 pt-2 border-t border-studio-hairline">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          className="w-10 h-9 rounded-lg flex items-center justify-center text-studio-muted hover:text-studio-text hover:bg-white/[0.05] disabled:opacity-25 disabled:pointer-events-none transition-colors"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          className="w-10 h-9 rounded-lg flex items-center justify-center text-studio-muted hover:text-studio-text hover:bg-white/[0.05] disabled:opacity-25 disabled:pointer-events-none transition-colors"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
