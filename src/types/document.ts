export interface StrokePoint {
  x: number;
  y: number;
  /** Simulated pressure / velocity weight (0.15 .. 1.25) */
  pressure: number;
  t: number;
}

export interface PathDrawable {
  id: string;
  kind: 'path';
  mode: 'pen' | 'brush' | 'eraser';
  points: StrokePoint[];
  color: string;
  size: number;
  opacity: number;
  pressureSimulation: boolean;
}

export interface ShapeDrawable {
  id: string;
  kind: 'shape';
  shape: 'rect' | 'ellipse' | 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeColor: string;
  strokeWidth: number;
  fillEnabled: boolean;
  fillColor: string;
  opacity: number;
}

export interface FillDrawable {
  id: string;
  kind: 'fill';
  /** Flood/layer fill or region polygon fill */
  color: string;
  opacity: number;
  /** Optional target shape ID if user clicked inside an existing closed vector shape, otherwise fills layer backdrop */
  bounds?: { x: number; y: number; width: number; height: number };
}

export type DrawableItem = PathDrawable | ShapeDrawable | FillDrawable;

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  items: DrawableItem[];
}

export interface DocumentState {
  version: 1;
  title: string;
  width: number;
  height: number;
  backgroundColor: string;
  layers: Layer[];
  activeLayerId: string;
  selectedItemId: string | null;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
