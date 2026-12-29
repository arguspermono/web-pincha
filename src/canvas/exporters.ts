import type { DocumentState, DrawableItem, StrokePoint } from '../types/document';
import { renderDocumentToCanvas } from './engine';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFilename(title: string): string {
  return (
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'pincha-artwork'
  );
}

export function exportDocumentAsPng(doc: DocumentState): void {
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = doc.width;
  exportCanvas.height = doc.height;
  const ctx = exportCanvas.getContext('2d');
  if (!ctx) return;

  renderDocumentToCanvas(ctx, doc, {
    showGrid: false,
    showSelectionOverlay: false,
  });

  exportCanvas.toBlob((blob) => {
    if (!blob) return;
    triggerBlobDownload(blob, `${sanitizeFilename(doc.title)}.png`);
  }, 'image/png');
}

function buildQuadraticSvgPathData(points: StrokePoint[]): string {
  const first = points[0];
  if (!first) return '';
  if (points.length === 1) {
    return `M ${first.x} ${first.y} L ${first.x + 0.1} ${first.y + 0.1}`;
  }
  const cmds: string[] = [`M ${first.x} ${first.y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    if (!curr || !next) continue;
    const midX = Number(((curr.x + next.x) * 0.5).toFixed(2));
    const midY = Number(((curr.y + next.y) * 0.5).toFixed(2));
    cmds.push(`Q ${curr.x} ${curr.y} ${midX} ${midY}`);
  }
  const last = points[points.length - 1];
  if (last) {
    cmds.push(`L ${last.x} ${last.y}`);
  }
  return cmds.join(' ');
}

function itemToSvgMarkup(item: DrawableItem, docWidth: number, docHeight: number): string {
  if (item.kind === 'fill') {
    const b = item.bounds ?? { x: 0, y: 0, width: docWidth, height: docHeight };
    return `      <rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="${item.color}" fill-opacity="${item.opacity}" />`;
  }
  if (item.kind === 'shape') {
    const fillAttr =
      item.fillEnabled && item.shape !== 'line' ? item.fillColor : 'none';
    const minX = Math.min(item.x1, item.x2);
    const minY = Math.min(item.y1, item.y2);
    const w = Math.abs(item.x2 - item.x1);
    const h = Math.abs(item.y2 - item.y1);

    if (item.shape === 'rect') {
      return `      <rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="${fillAttr}" stroke="${item.strokeColor}" stroke-width="${item.strokeWidth}" opacity="${item.opacity}" stroke-linejoin="round" />`;
    }
    if (item.shape === 'ellipse') {
      return `      <ellipse cx="${minX + w / 2}" cy="${minY + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fillAttr}" stroke="${item.strokeColor}" stroke-width="${item.strokeWidth}" opacity="${item.opacity}" />`;
    }
    return `      <line x1="${item.x1}" y1="${item.y1}" x2="${item.x2}" y2="${item.y2}" stroke="${item.strokeColor}" stroke-width="${item.strokeWidth}" stroke-linecap="round" opacity="${item.opacity}" />`;
  }

  const d = buildQuadraticSvgPathData(item.points);
  if (!d) return '';
  const avgPressure =
    item.mode === 'brush' && item.pressureSimulation && item.points.length > 0
      ? item.points.reduce((acc, p) => acc + p.pressure, 0) / item.points.length
      : 1;
  const width = Number((item.size * avgPressure).toFixed(2));
  return `      <path d="${d}" fill="none" stroke="${item.color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${item.opacity}" />`;
}

export function serializeDocumentToSvg(doc: DocumentState): string {
  const defs: string[] = [];
  const groups: string[] = [];

  for (const layer of doc.layers) {
    if (!layer.visible || layer.items.length === 0) continue;

    const erasers = layer.items.filter(
      (it): it is Extract<DrawableItem, { kind: 'path' }> =>
        it.kind === 'path' && it.mode === 'eraser'
    );

    let maskAttr = '';
    if (erasers.length > 0) {
      const maskId = `mask_${layer.id}`;
      const maskPaths = erasers
        .map((er) => {
          const d = buildQuadraticSvgPathData(er.points);
          return `        <path d="${d}" fill="none" stroke="black" stroke-width="${er.size}" stroke-linecap="round" stroke-linejoin="round" />`;
        })
        .join('\n');
      defs.push(
        `    <mask id="${maskId}">\n      <rect x="0" y="0" width="${doc.width}" height="${doc.height}" fill="white" />\n${maskPaths}\n    </mask>`
      );
      maskAttr = ` mask="url(#${maskId})"`;
    }

    const drawnItems = layer.items
      .filter((it) => !(it.kind === 'path' && it.mode === 'eraser'))
      .map((it) => itemToSvgMarkup(it, doc.width, doc.height))
      .filter(Boolean)
      .join('\n');

    groups.push(
      `  <g id="${layer.id}" data-name="${layer.name.replace(/"/g, '&quot;')}" opacity="${layer.opacity}"${maskAttr}>\n${drawnItems}\n  </g>`
    );
  }

  const defsBlock = defs.length > 0 ? `  <defs>\n${defs.join('\n')}\n  </defs>\n` : '';
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${doc.width} ${doc.height}" width="${doc.width}" height="${doc.height}">`,
    defsBlock +
      `  <rect width="${doc.width}" height="${doc.height}" fill="${doc.backgroundColor}" />`,
    groups.join('\n'),
    `</svg>`,
  ].join('\n');
}

export function exportDocumentAsSvg(doc: DocumentState): void {
  const svg = serializeDocumentToSvg(doc);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(doc.title)}.svg`);
}

export function exportDocumentAsJson(doc: DocumentState): void {
  const json = JSON.stringify(doc, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(doc.title)}.pincha.json`);
}

export function parseDocumentFromJson(raw: string): DocumentState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('layers' in parsed) ||
      !('width' in parsed) ||
      !('height' in parsed)
    ) {
      return null;
    }
    const candidate = parsed as DocumentState;
    if (!Array.isArray(candidate.layers) || candidate.layers.length === 0) {
      return null;
    }
    return {
      version: 1,
      title: typeof candidate.title === 'string' ? candidate.title : 'Imported Project',
      width: Number(candidate.width) || 1280,
      height: Number(candidate.height) || 840,
      backgroundColor:
        typeof candidate.backgroundColor === 'string' ? candidate.backgroundColor : '#f8f8f6',
      layers: candidate.layers,
      activeLayerId:
        candidate.activeLayerId || candidate.layers[candidate.layers.length - 1]?.id || '',
      selectedItemId: null,
    };
  } catch {
    return null;
  }
}
