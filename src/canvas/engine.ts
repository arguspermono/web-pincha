import type {
  BoundingBox,
  DocumentState,
  DrawableItem,
  Layer,
  PathDrawable,
  ShapeDrawable,
  StrokePoint,
} from '../types/document';

const layerCanvasCache = new Map<string, HTMLCanvasElement>();

function getOffscreenLayerCanvas(id: string, width: number, height: number): HTMLCanvasElement {
  let canvas = layerCanvasCache.get(id);
  if (!canvas) {
    canvas = document.createElement('canvas');
    layerCanvasCache.set(id, canvas);
  }
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
}

export function drawSmoothQuadraticPath(
  ctx: CanvasRenderingContext2D,
  points: StrokePoint[]
): void {
  const first = points[0];
  if (!first) return;

  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(first.x, first.y, 0.5, 0, Math.PI * 2);
    return;
  }

  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    if (!curr || !next) continue;
    const midX = (curr.x + next.x) * 0.5;
    const midY = (curr.y + next.y) * 0.5;
    ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }

  const last = points[points.length - 1];
  if (last) {
    ctx.lineTo(last.x, last.y);
  }
}

function drawPressureBrushStroke(ctx: CanvasRenderingContext2D, item: PathDrawable): void {
  const pts = item.points;
  const first = pts[0];
  if (!first) return;

  ctx.fillStyle = item.color;
  ctx.strokeStyle = item.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    const r = Math.max(0.75, (item.size * first.pressure) / 2);
    ctx.beginPath();
    ctx.arc(first.x, first.y, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Subdivide quadratic segments with interpolated pressure for silky variable-width brush
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (!p0 || !p1) continue;

    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1.5, item.size * 0.22)));

    let prevX = p0.x;
    let prevY = p0.y;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = p0.x + (p1.x - p0.x) * t;
      const y = p0.y + (p1.y - p0.y) * t;
      const pressure = p0.pressure + (p1.pressure - p0.pressure) * t;
      const width = Math.max(1, item.size * pressure);

      ctx.beginPath();
      ctx.lineWidth = width;
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(x, y);
      ctx.stroke();

      prevX = x;
      prevY = y;
    }
  }
}

export function renderDrawableItem(
  ctx: CanvasRenderingContext2D,
  item: DrawableItem,
  docWidth: number,
  docHeight: number
): void {
  ctx.save();

  if (item.kind === 'fill') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = item.opacity;
    ctx.fillStyle = item.color;
    if (item.bounds) {
      ctx.fillRect(item.bounds.x, item.bounds.y, item.bounds.width, item.bounds.height);
    } else {
      ctx.fillRect(0, 0, docWidth, docHeight);
    }
    ctx.restore();
    return;
  }

  if (item.kind === 'shape') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = item.strokeColor;
    ctx.lineWidth = item.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const minX = Math.min(item.x1, item.x2);
    const minY = Math.min(item.y1, item.y2);
    const w = Math.abs(item.x2 - item.x1);
    const h = Math.abs(item.y2 - item.y1);

    ctx.beginPath();
    if (item.shape === 'rect') {
      ctx.rect(minX, minY, w, h);
    } else if (item.shape === 'ellipse') {
      ctx.ellipse(minX + w / 2, minY + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
    }

    if (item.fillEnabled && item.shape !== 'line') {
      ctx.fillStyle = item.fillColor;
      ctx.fill();
    }
    if (item.strokeWidth > 0) {
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // PathDrawable
  if (item.points.length === 0) {
    ctx.restore();
    return;
  }

  if (item.mode === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = item.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawSmoothQuadraticPath(ctx, item.points);
    ctx.stroke();
  } else if (item.mode === 'brush' && item.pressureSimulation) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = item.opacity;
    drawPressureBrushStroke(ctx, item);
  } else {
    // Crisp uniform vector pen
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = item.opacity;
    ctx.strokeStyle = item.color;
    ctx.lineWidth = item.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawSmoothQuadraticPath(ctx, item.points);
    ctx.stroke();
  }

  ctx.restore();
}

export interface EphemeralOverlayEntry {
  item: DrawableItem;
  opacityScale: number;
}

export interface RenderOptions {
  draftItem?: DrawableItem | null;
  isTestModeDraft?: boolean;
  ephemeralItems?: EphemeralOverlayEntry[];
  showGrid?: boolean;
  gridSize?: number;
  showSelectionOverlay?: boolean;
}

export function renderDocumentToCanvas(
  targetCtx: CanvasRenderingContext2D,
  doc: DocumentState,
  options: RenderOptions = {}
): void {
  const { width, height } = doc;
  targetCtx.save();
  targetCtx.clearRect(0, 0, width, height);

  // 1. Artboard paper backdrop
  targetCtx.fillStyle = doc.backgroundColor;
  targetCtx.fillRect(0, 0, width, height);

  // 2. Optional subtle editorial grid
  if (options.showGrid) {
    const step = options.gridSize ?? 32;
    targetCtx.save();
    targetCtx.strokeStyle = 'rgba(17, 19, 24, 0.06)';
    targetCtx.lineWidth = 1;
    targetCtx.beginPath();
    for (let x = step; x < width; x += step) {
      targetCtx.moveTo(x + 0.5, 0);
      targetCtx.lineTo(x + 0.5, height);
    }
    for (let y = step; y < height; y += step) {
      targetCtx.moveTo(0, y + 0.5);
      targetCtx.lineTo(width, y + 0.5);
    }
    targetCtx.stroke();
    targetCtx.restore();
  }

  // 3. Render each visible layer onto an offscreen layer buffer so layer-scoped erasers work accurately
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    const isDraftTarget =
      !options.isTestModeDraft &&
      Boolean(options.draftItem) &&
      layer.id === doc.activeLayerId &&
      !layer.locked;
    if (layer.items.length === 0 && !isDraftTarget) continue;

    const layerCanvas = getOffscreenLayerCanvas(layer.id, width, height);
    const lctx = layerCanvas.getContext('2d');
    if (!lctx) continue;

    lctx.clearRect(0, 0, width, height);
    for (const item of layer.items) {
      renderDrawableItem(lctx, item, width, height);
    }
    if (isDraftTarget && options.draftItem) {
      renderDrawableItem(lctx, options.draftItem, width, height);
    }

    targetCtx.save();
    targetCtx.globalAlpha = layer.opacity;
    targetCtx.drawImage(layerCanvas, 0, 0);
    targetCtx.restore();
  }

  // 3b. Non-Destructive Ephemeral Test Mode Overlay (never mutates real layers)
  const hasEphemeralList =
    options.ephemeralItems !== undefined && options.ephemeralItems.length > 0;
  const hasTestDraft = Boolean(options.isTestModeDraft && options.draftItem);

  if (hasEphemeralList || hasTestDraft) {
    const testCanvas = getOffscreenLayerCanvas(
      '__ephemeral_test_layer__',
      width,
      height
    );
    const tctx = testCanvas.getContext('2d');
    if (tctx) {
      tctx.clearRect(0, 0, width, height);

      const renderTestEntry = (item: DrawableItem, fade: number) => {
        if (item.kind === 'path' && item.mode === 'eraser') {
          // Erase any existing ephemeral test ink AND show a subtle dashed guide so user sees eraser test path
          renderDrawableItem(tctx, item, width, height);
          tctx.save();
          tctx.globalCompositeOperation = 'source-over';
          tctx.globalAlpha = 0.45 * fade;
          tctx.strokeStyle = '#a855f7';
          tctx.lineWidth = Math.max(2, item.size);
          tctx.lineCap = 'round';
          tctx.lineJoin = 'round';
          tctx.setLineDash([6, 6]);
          drawSmoothQuadraticPath(tctx, item.points);
          tctx.stroke();
          tctx.restore();
          return;
        }
        tctx.save();
        renderDrawableItem(
          tctx,
          { ...item, opacity: item.opacity * fade },
          width,
          height
        );
        tctx.restore();
      };

      if (options.ephemeralItems) {
        for (const entry of options.ephemeralItems) {
          renderTestEntry(entry.item, entry.opacityScale);
        }
      }
      if (hasTestDraft && options.draftItem) {
        renderTestEntry(options.draftItem, 1);
      }

      targetCtx.save();
      targetCtx.drawImage(testCanvas, 0, 0);
      targetCtx.restore();
    }
  }

  // 4. Selection bounding box overlay
  if (options.showSelectionOverlay && doc.selectedItemId) {
    const found = findItemById(doc, doc.selectedItemId);
    if (found) {
      const box = getItemBoundingBox(found.item, width, height);
      drawSelectionFrame(targetCtx, box);
    }
  }

  targetCtx.restore();
}

function drawSelectionFrame(ctx: CanvasRenderingContext2D, box: BoundingBox): void {
  const pad = 6;
  const x = box.x - pad;
  const y = box.y - pad;
  const w = Math.max(8, box.width + pad * 2);
  const h = Math.max(8, box.height + pad * 2);

  ctx.save();
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);

  const corners: Array<[number, number]> = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  ctx.fillStyle = '#ffffff';
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.rect(cx - 4, cy - 4, 8, 8);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function getItemBoundingBox(
  item: DrawableItem,
  docWidth = 1280,
  docHeight = 840
): BoundingBox {
  if (item.kind === 'fill') {
    return item.bounds ?? { x: 0, y: 0, width: docWidth, height: docHeight };
  }
  if (item.kind === 'shape') {
    const minX = Math.min(item.x1, item.x2);
    const minY = Math.min(item.y1, item.y2);
    const maxX = Math.max(item.x1, item.x2);
    const maxY = Math.max(item.y1, item.y2);
    return {
      x: minX,
      y: minY,
      width: Math.max(2, maxX - minX),
      height: Math.max(2, maxY - minY),
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of item.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const half = item.size / 2;
  return {
    x: minX - half,
    y: minY - half,
    width: Math.max(4, maxX - minX + item.size),
    height: Math.max(4, maxY - minY + item.size),
  };
}

export function findItemById(
  doc: DocumentState,
  itemId: string
): { layer: Layer; item: DrawableItem } | null {
  for (const layer of doc.layers) {
    const found = layer.items.find((it) => it.id === itemId);
    if (found) return { layer, item: found };
  }
  return null;
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTestItem(item: DrawableItem, x: number, y: number): boolean {
  if (item.kind === 'fill') return false;
  if (item.kind === 'shape') {
    if (item.shape === 'line') {
      return (
        pointToSegmentDistance(x, y, item.x1, item.y1, item.x2, item.y2) <=
        Math.max(10, item.strokeWidth + 6)
      );
    }
    const minX = Math.min(item.x1, item.x2);
    const maxX = Math.max(item.x1, item.x2);
    const minY = Math.min(item.y1, item.y2);
    const maxY = Math.max(item.y1, item.y2);
    const pad = Math.max(8, item.strokeWidth);
    return x >= minX - pad && x <= maxX + pad && y >= minY - pad && y <= maxY + pad;
  }

  if (item.mode === 'eraser') return false;
  const hitRadius = Math.max(10, item.size * 0.8 + 6);
  if (item.points.length === 1) {
    const p0 = item.points[0];
    return p0 ? Math.hypot(x - p0.x, y - p0.y) <= hitRadius : false;
  }
  for (let i = 0; i < item.points.length - 1; i++) {
    const a = item.points[i];
    const b = item.points[i + 1];
    if (!a || !b) continue;
    if (pointToSegmentDistance(x, y, a.x, a.y, b.x, b.y) <= hitRadius) {
      return true;
    }
  }
  return false;
}

export function hitTestDocument(
  doc: DocumentState,
  x: number,
  y: number
): { layerId: string; item: DrawableItem } | null {
  for (let l = doc.layers.length - 1; l >= 0; l--) {
    const layer = doc.layers[l];
    if (!layer || !layer.visible || layer.locked) continue;
    for (let i = layer.items.length - 1; i >= 0; i--) {
      const item = layer.items[i];
      if (item && hitTestItem(item, x, y)) {
        return { layerId: layer.id, item };
      }
    }
  }
  return null;
}

export function hitTestClosedShapeForFill(
  doc: DocumentState,
  x: number,
  y: number
): ShapeDrawable | null {
  const activeLayer = doc.layers.find((l) => l.id === doc.activeLayerId);
  if (!activeLayer || !activeLayer.visible || activeLayer.locked) return null;

  for (let i = activeLayer.items.length - 1; i >= 0; i--) {
    const item = activeLayer.items[i];
    if (!item || item.kind !== 'shape' || item.shape === 'line') continue;
    const minX = Math.min(item.x1, item.x2);
    const maxX = Math.max(item.x1, item.x2);
    const minY = Math.min(item.y1, item.y2);
    const maxY = Math.max(item.y1, item.y2);
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
      return item;
    }
  }
  return null;
}

export function translateDrawableItem(
  item: DrawableItem,
  dx: number,
  dy: number
): DrawableItem {
  if (item.kind === 'fill') {
    if (!item.bounds) return item;
    return {
      ...item,
      bounds: {
        ...item.bounds,
        x: item.bounds.x + dx,
        y: item.bounds.y + dy,
      },
    };
  }
  if (item.kind === 'shape') {
    return {
      ...item,
      x1: Number((item.x1 + dx).toFixed(2)),
      y1: Number((item.y1 + dy).toFixed(2)),
      x2: Number((item.x2 + dx).toFixed(2)),
      y2: Number((item.y2 + dy).toFixed(2)),
    };
  }
  return {
    ...item,
    points: item.points.map((pt) => ({
      ...pt,
      x: Number((pt.x + dx).toFixed(2)),
      y: Number((pt.y + dy).toFixed(2)),
    })),
  };
}

export function sampleHexColorFromCanvas(
  canvas: HTMLCanvasElement,
  canvasX: number,
  canvasY: number
): string | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const ix = Math.max(0, Math.min(canvas.width - 1, Math.round(canvasX)));
  const iy = Math.max(0, Math.min(canvas.height - 1, Math.round(canvasY)));
  const pixel = ctx.getImageData(ix, iy, 1, 1).data;
  const r = pixel[0] ?? 0;
  const g = pixel[1] ?? 0;
  const b = pixel[2] ?? 0;
  return (
    '#' +
    [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
  );
}
