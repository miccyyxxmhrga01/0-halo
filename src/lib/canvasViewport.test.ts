import { describe, expect, it } from 'vitest';
import type { HaloNode } from '../types/halo';
import {
  DEFAULT_AI_WIN_H,
  DEFAULT_AI_WIN_W,
  DEFAULT_DOCK_INSET,
  DEFAULT_SIDEBAR_INSET,
  DEFAULT_TOP_HUD_INSET,
  EDGE_GAP,
  computeViewportForBoundsInUsableArea,
  getNodesBoundingRect,
  getUsableCanvasInsets,
  outputSlot,
  workerSlot,
} from './canvasViewport';

function makeAiNode(
  id: string,
  x: number,
  y: number,
  opts?: {
    styleW?: number;
    styleH?: number;
    measuredW?: number;
    measuredH?: number;
  }
): HaloNode {
  return {
    id,
    type: 'aiCard',
    position: { x, y },
    ...(opts?.styleW !== undefined || opts?.styleH !== undefined
      ? { style: { width: opts.styleW, height: opts.styleH } }
      : {}),
    ...(opts?.measuredW !== undefined || opts?.measuredH !== undefined
      ? { measured: { width: opts.measuredW, height: opts.measuredH } }
      : {}),
    data: {
      providerId: 'claude',
      label: id,
      color: '#D97757',
      effort: 'high',
      connectedToWork: true,
      windowRole: 'lead',
      spawnedBy: null,
      status: 'idle',
      draft: '',
      messages: [],
      pendingHandoffPrompt: null,
      activeRunId: null,
    },
  };
}

function makeOutputNode(id: string, x: number, y: number): HaloNode {
  return {
    id,
    type: 'outputCard',
    position: { x, y },
    data: {
      title: 'Output',
      hasOutput: true,
      summary: 'Done',
      answerMarkdown: 'Done',
      previewHtml: '',
      trace: [],
      savedToAion: false,
    },
  };
}

describe('canvasViewport', () => {
  it('computes usable insets for open/closed sidebar, HUD visibility, and live measurements', () => {
    expect(
      getUsableCanvasInsets({
        sidebarOpen: false,
        showHud: false,
        viewportHeight: 860,
      })
    ).toEqual({
      top: EDGE_GAP,
      right: EDGE_GAP,
      bottom: EDGE_GAP,
      left: EDGE_GAP,
    });

    expect(
      getUsableCanvasInsets({
        sidebarOpen: true,
        showHud: true,
        viewportHeight: 860,
      })
    ).toEqual({
      top: DEFAULT_TOP_HUD_INSET,
      right: EDGE_GAP,
      bottom: DEFAULT_DOCK_INSET,
      left: DEFAULT_SIDEBAR_INSET,
    });

    expect(
      getUsableCanvasInsets({
        sidebarOpen: true,
        showHud: true,
        viewportHeight: 860,
        sidebarRight: 252,
        topHudBottom: 56,
        dockTop: 800,
      })
    ).toEqual({
      top: 74,
      right: EDGE_GAP,
      bottom: 80,
      left: 272,
    });
  });

  it('fits Claude, Codex Together, and Gemini Separate inside usable bounds at 1380x860 with sidebar open', () => {
    const claude = makeAiNode('claude', 360, 70, { styleW: 360, styleH: 300 });
    const codex = makeAiNode('codex', 792, 70, { styleW: 360, styleH: 300 });
    const gemini = makeAiNode('gemini', 1224, 70, { styleW: 360, styleH: 300 });

    const bounds = getNodesBoundingRect([claude, codex, gemini]);
    expect(bounds).not.toBeNull();

    const viewportWidth = 1380;
    const viewportHeight = 860;
    const insets = getUsableCanvasInsets({
      sidebarOpen: true,
      showHud: true,
      viewportHeight,
    });
    const vp = computeViewportForBoundsInUsableArea(bounds!, {
      viewportWidth,
      viewportHeight,
      insets,
      minZoom: 0.35,
      maxZoom: 1.0,
      paddingPx: 20,
    });

    const claudeLeft = vp.x + claude.position.x * vp.zoom;
    const geminiRight = vp.x + (gemini.position.x + 360) * vp.zoom;
    const topEdge = vp.y + claude.position.y * vp.zoom;
    const bottomEdge = vp.y + (claude.position.y + 300) * vp.zoom;

    expect(claudeLeft).toBeGreaterThanOrEqual(272);
    expect(geminiRight).toBeLessThanOrEqual(1356);
    expect(topEdge).toBeGreaterThanOrEqual(72);
    expect(bottomEdge).toBeLessThanOrEqual(776);
  });

  it('keeps multi-row and Output card layouts above the bottom dock and below the top HUD', () => {
    const lead = makeAiNode('lead', 360, 70, { styleW: 360, styleH: 300 });
    const worker = makeAiNode('worker', 360, 462, { styleW: 340, styleH: 290 });
    const output = makeOutputNode('output', 300, 848);

    const bounds = getNodesBoundingRect([lead, worker, output])!;
    const insets = getUsableCanvasInsets({
      sidebarOpen: true,
      showHud: true,
      viewportHeight: 860,
    });
    const vp = computeViewportForBoundsInUsableArea(bounds, {
      viewportWidth: 1380,
      viewportHeight: 860,
      insets,
      minZoom: 0.35,
      maxZoom: 1.0,
      paddingPx: 20,
    });

    const screenLeft = vp.x + bounds.x * vp.zoom;
    const screenRight = vp.x + (bounds.x + bounds.width) * vp.zoom;
    const screenTop = vp.y + bounds.y * vp.zoom;
    const screenBottom = vp.y + (bounds.y + bounds.height) * vp.zoom;

    expect(screenLeft).toBeGreaterThanOrEqual(insets.left);
    expect(screenRight).toBeLessThanOrEqual(1380 - insets.right);
    expect(screenTop).toBeGreaterThanOrEqual(insets.top);
    expect(screenBottom).toBeLessThanOrEqual(860 - insets.bottom);
  });

  it('uses style and default dimensions when measured values are missing or zero', () => {
    const unmeasuredStyled = makeAiNode('a', 100, 50, {
      styleW: 400,
      styleH: 320,
      measuredW: 0,
      measuredH: 0,
    });
    const unmeasuredDefault = makeAiNode('b', 600, 50);

    const bounds = getNodesBoundingRect([unmeasuredStyled, unmeasuredDefault]);
    expect(bounds).toEqual({
      x: 100,
      y: 50,
      width: 600 + DEFAULT_AI_WIN_W - 100,
      height: Math.max(320, DEFAULT_AI_WIN_H),
    });
    expect(getNodesBoundingRect([])).toBeNull();
  });
});

it('places an automatic worker in the horizontal gap and keeps Output readable above the dock', () => {
  const lead = makeAiNode('lead', 360, 70);
  const solo = makeAiNode('solo', 1224, 70);
  const slot = workerSlot([lead, solo], lead, 340, 290);
  expect(slot.y).toBe(70);
  expect(slot.x).toBeGreaterThanOrEqual(752);
  expect(slot.x + 340).toBeLessThan(1224);
  const nodes = [lead, solo, makeAiNode('worker', slot.x, slot.y)];
  const output = outputSlot(nodes, ['lead','worker']);
  const result = makeAiNode('result', output.x, output.y, {styleW:480, styleH:240});
  const bounds = getNodesBoundingRect([...nodes, result])!;
  const insets = getUsableCanvasInsets({ sidebarOpen:true, showHud:true, viewportHeight:794, dockTop:738 });
  const vp = computeViewportForBoundsInUsableArea(bounds, {viewportWidth:1536, viewportHeight:794, insets});
  expect(vp.zoom).toBeGreaterThan(0.88);
  expect(vp.y + (output.y + 240) * vp.zoom).toBeLessThan(738);
});

it('respects resized cards when placing Output', () => {
  const nodes = [makeAiNode('lead', 0, 0),makeAiNode('other', 0, 356,{measuredH:400})];
  expect(outputSlot(nodes, ['lead']).y).toBeGreaterThan(756);
});
