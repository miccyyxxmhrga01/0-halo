import type { HaloNode } from '../types/halo';

export interface CanvasInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface RectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export const DEFAULT_AI_WIN_W = 360;
export const DEFAULT_AI_WIN_H = 300;
export const OUTPUT_WIN_W = 480;
export const OUTPUT_WIN_H = 240;

export const EDGE_GAP = 24;
export const CHROME_GAP = 20;
export const DEFAULT_SIDEBAR_INSET = 272;
export const DEFAULT_TOP_HUD_INSET = 72;
export const DEFAULT_DOCK_INSET = 84;

function positiveDimension(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

export function getNodeDimensions(node: HaloNode): { width: number; height: number } {
  const defaultWidth = node.type === 'outputCard' ? OUTPUT_WIN_W : DEFAULT_AI_WIN_W;
  const defaultHeight = node.type === 'outputCard' ? OUTPUT_WIN_H : DEFAULT_AI_WIN_H;
  const style = node.style as { width?: number; height?: number } | undefined;

  const width =
    positiveDimension(node.measured?.width) ??
    positiveDimension(style?.width) ??
    positiveDimension(node.width) ??
    defaultWidth;

  const height =
    positiveDimension(node.measured?.height) ??
    positiveDimension(style?.height) ??
    positiveDimension(node.height) ??
    defaultHeight;

  return { width, height };
}

export function getNodesBoundingRect(nodes: HaloNode[]): RectBounds | null {
  if (nodes.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const { width, height } = getNodeDimensions(node);
    const x1 = node.position.x;
    const y1 = node.position.y;
    const x2 = x1 + width;
    const y2 = y1 + height;

    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function getUsableCanvasInsets(opts: {
  sidebarOpen: boolean;
  showHud: boolean;
  viewportHeight: number;
  sidebarRight?: number;
  topHudBottom?: number;
  dockTop?: number;
}): CanvasInsets {
  const left = opts.sidebarOpen
    ? opts.sidebarRight && opts.sidebarRight > 0
      ? Math.ceil(opts.sidebarRight) + CHROME_GAP
      : DEFAULT_SIDEBAR_INSET
    : EDGE_GAP;

  const top = opts.showHud
    ? opts.topHudBottom && opts.topHudBottom > 0
      ? Math.ceil(opts.topHudBottom) + 18
      : DEFAULT_TOP_HUD_INSET
    : EDGE_GAP;

  const bottom = opts.showHud
    ? opts.dockTop && opts.dockTop > 0 && opts.viewportHeight > 0
      ? Math.max(EDGE_GAP, Math.ceil(opts.viewportHeight - opts.dockTop) + CHROME_GAP)
      : DEFAULT_DOCK_INSET
    : EDGE_GAP;

  return {
    top,
    right: EDGE_GAP,
    bottom,
    left,
  };
}

export function measureUsableCanvasInsets(opts: {
  sidebarOpen: boolean;
  showHud: boolean;
  viewportHeight: number;
}): CanvasInsets {
  if (typeof document === 'undefined') {
    return getUsableCanvasInsets(opts);
  }

  let sidebarRight: number | undefined;
  let topHudBottom: number | undefined;
  let dockTop: number | undefined;

  if (opts.sidebarOpen) {
    const sidebarEl = document.querySelector('[data-halo-sidebar]');
    const rect = sidebarEl?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      sidebarRight = rect.right;
    }
  }

  if (opts.showHud) {
    const topHudEl = document.querySelector('[data-halo-top-hud]');
    const topRect = topHudEl?.getBoundingClientRect();
    if (topRect && topRect.width > 0 && topRect.height > 0) {
      topHudBottom = topRect.bottom;
    }

    const dockEl = document.querySelector('[data-halo-dock]');
    const dockRect = dockEl?.getBoundingClientRect();
    if (dockRect && dockRect.width > 0 && dockRect.height > 0) {
      dockTop = dockRect.top;
    }
  }

  return getUsableCanvasInsets({
    ...opts,
    sidebarRight,
    topHudBottom,
    dockTop,
  });
}

export function computeViewportForBoundsInUsableArea(
  bounds: RectBounds,
  opts: {
    viewportWidth: number;
    viewportHeight: number;
    insets: CanvasInsets;
    minZoom?: number;
    maxZoom?: number;
    paddingPx?: number;
  }
): CanvasViewport {
  const { viewportWidth, viewportHeight, insets } = opts;
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return { x: 0, y: 0, zoom: 1 };
  }

  const rawUsableWidth = viewportWidth - insets.left - insets.right;
  const rawUsableHeight = viewportHeight - insets.top - insets.bottom;

  const usableLeft = rawUsableWidth > 40 ? insets.left : 0;
  const usableTop = rawUsableHeight > 40 ? insets.top : 0;
  const usableWidth = rawUsableWidth > 40 ? rawUsableWidth : viewportWidth;
  const usableHeight = rawUsableHeight > 40 ? rawUsableHeight : viewportHeight;

  const paddingPx = opts.paddingPx ?? 20;
  const minZoom = opts.minZoom ?? 0.35;
  const maxZoom = opts.maxZoom ?? 1.0;

  const availW = Math.max(1, usableWidth - paddingPx * 2);
  const availH = Math.max(1, usableHeight - paddingPx * 2);

  const rawZoom = Math.min(
    availW / Math.max(1, bounds.width),
    availH / Math.max(1, bounds.height)
  );
  const zoom = Math.min(maxZoom, Math.max(minZoom, rawZoom));

  const usableCenterX = usableLeft + usableWidth / 2;
  const usableCenterY = usableTop + usableHeight / 2;

  return {
    x: usableCenterX - (bounds.x + bounds.width / 2) * zoom,
    y: usableCenterY - (bounds.y + bounds.height / 2) * zoom,
    zoom,
  };
}


// Keep the lead and its workers on one row where possible. Respect manually
// positioned and resized windows, including Separate windows.
export function workerSlot(nodes: HaloNode[], lead: HaloNode, width: number, height: number) {
  const { x, y } = lead.position;
  const start = x + getNodeDimensions(lead).width + 48;
  const obstacles = nodes.map(n => ({ ...n.position, ...getNodeDimensions(n) }));
  let left = start;
  for (const rect of obstacles.sort((a, b) => a.x - b.x)) {
    if (rect.y + rect.height + 24 <= y || rect.y >= y + height + 24) continue;
    if (rect.x + rect.width + 32 <= left) continue;
    if (left + width + 32 <= rect.x) break;
    left = rect.x + rect.width + 48;
  }
  return { x: left, y };
}

// Do not reposition the user's cards to make room for a newly created result.
export function outputSlot(nodes: HaloNode[], sources: string[]) {
  const linked = nodes.filter(n => sources.includes(n.id));
  const bounds = getNodesBoundingRect(linked.length ? linked : nodes);
  if (!bounds) return { x: 360, y: 70 };
  const x = bounds.x + (bounds.width - OUTPUT_WIN_W) / 2;
  let y = bounds.y + bounds.height + 48;
  for (const n of [...nodes].sort((a, b) => a.position.y - b.position.y)) {
    const size = getNodeDimensions(n);
    if (n.position.x + size.width + 20 <= x || n.position.x >= x + OUTPUT_WIN_W + 20) continue;
    if (n.position.y + size.height + 20 <= y || n.position.y >= y + OUTPUT_WIN_H + 20) continue;
    y = n.position.y + size.height + 48;
  }
  return { x, y };
}
