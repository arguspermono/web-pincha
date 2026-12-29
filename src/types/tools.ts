export type ToolType =
  | 'select'
  | 'pen'
  | 'brush'
  | 'eraser'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'fill'
  | 'eyedropper'
  | 'hand';

export interface BrushSettings {
  size: number; // 1..120 px
  opacity: number; // 0.05..1.0
  stabilizer: number; // 0..100
  color: string; // #RRGGBB
  fillShapes: boolean;
  fillColor: string;
  pressureSimulation: boolean;
}

export interface WorkspaceView {
  zoom: number; // 0.2..4.0
  panX: number;
  panY: number;
  showGrid: boolean;
  snapToGrid: boolean;
  gridSize: number;
}

export const DEFAULT_BRUSH_SETTINGS: BrushSettings = {
  size: 8,
  opacity: 1,
  stabilizer: 45,
  color: '#111318',
  fillShapes: false,
  fillColor: '#38bdf8',
  pressureSimulation: true,
};

export const DEFAULT_WORKSPACE_VIEW: WorkspaceView = {
  zoom: 0.85,
  panX: 0,
  panY: 0,
  showGrid: true,
  snapToGrid: false,
  gridSize: 32,
};

export const STUDIO_SWATCHES: readonly string[] = [
  '#111318',
  '#ffffff',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#38bdf8',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#78716c',
];
