import type { DocumentState, DrawableItem, Layer } from '../types/document';

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createLayer(name: string): Layer {
  return {
    id: createId('layer'),
    name,
    visible: true,
    locked: false,
    opacity: 1,
    items: [],
  };
}

export function createInitialDocument(width = 1280, height = 840): DocumentState {
  const sketchLayer = createLayer('Layer 1 — Ink');
  const baseLayer = createLayer('Layer 0 — Base');
  return {
    version: 1,
    title: 'Untitled Artwork',
    width,
    height,
    backgroundColor: '#f8f8f6',
    layers: [baseLayer, sketchLayer],
    activeLayerId: sketchLayer.id,
    selectedItemId: null,
  };
}

export function getActiveLayer(doc: DocumentState): Layer | undefined {
  return doc.layers.find((l) => l.id === doc.activeLayerId) ?? doc.layers[doc.layers.length - 1];
}

export function addLayerToDoc(doc: DocumentState): DocumentState {
  const nextIndex = doc.layers.length;
  const newLayer = createLayer(`Layer ${nextIndex}`);
  return {
    ...doc,
    layers: [...doc.layers, newLayer],
    activeLayerId: newLayer.id,
  };
}

export function removeLayerFromDoc(doc: DocumentState, layerId: string): DocumentState {
  if (doc.layers.length <= 1) return doc;
  const remaining = doc.layers.filter((l) => l.id !== layerId);
  const nextActive =
    doc.activeLayerId === layerId
      ? (remaining[remaining.length - 1]?.id ?? doc.activeLayerId)
      : doc.activeLayerId;
  return {
    ...doc,
    layers: remaining,
    activeLayerId: nextActive,
    selectedItemId: null,
  };
}

export function toggleLayerVisibility(doc: DocumentState, layerId: string): DocumentState {
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
  };
}

export function toggleLayerLock(doc: DocumentState, layerId: string): DocumentState {
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.id === layerId ? { ...l, locked: !l.locked } : l)),
  };
}

export function updateLayerOpacity(
  doc: DocumentState,
  layerId: string,
  opacity: number
): DocumentState {
  const clamped = Math.max(0.05, Math.min(1, opacity));
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.id === layerId ? { ...l, opacity: clamped } : l)),
  };
}

export function renameLayer(doc: DocumentState, layerId: string, name: string): DocumentState {
  const trimmed = name.trim();
  if (!trimmed) return doc;
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.id === layerId ? { ...l, name: trimmed } : l)),
  };
}

export function reorderLayer(
  doc: DocumentState,
  layerId: string,
  direction: 'up' | 'down'
): DocumentState {
  // Note: layers[0] is bottom, layers[length - 1] is top of visual stack
  const idx = doc.layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return doc;
  const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (swapIdx < 0 || swapIdx >= doc.layers.length) return doc;

  const copy = [...doc.layers];
  const a = copy[idx];
  const b = copy[swapIdx];
  if (!a || !b) return doc;
  copy[idx] = b;
  copy[swapIdx] = a;
  return {
    ...doc,
    layers: copy,
  };
}

export function appendItemToActiveLayer(
  doc: DocumentState,
  item: DrawableItem
): DocumentState {
  const target = getActiveLayer(doc);
  if (!target || target.locked || !target.visible) return doc;
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id === target.id ? { ...l, items: [...l.items, item] } : l
    ),
  };
}

export function clearActiveLayer(doc: DocumentState): DocumentState {
  const target = getActiveLayer(doc);
  if (!target || target.locked) return doc;
  return {
    ...doc,
    selectedItemId: null,
    layers: doc.layers.map((l) => (l.id === target.id ? { ...l, items: [] } : l)),
  };
}

export function clearEntireDocument(doc: DocumentState): DocumentState {
  return {
    ...doc,
    selectedItemId: null,
    layers: doc.layers.map((l) => (l.locked ? l : { ...l, items: [] })),
  };
}
