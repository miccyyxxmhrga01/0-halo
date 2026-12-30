import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Panel,
  ReactFlow,
  useNodesInitialized,
  useReactFlow,
} from '@xyflow/react';
import { FolderOpen, GitBranch, Globe, Sparkles, Square } from 'lucide-react';
import {
  computeViewportForBoundsInUsableArea,
  getNodesBoundingRect,
  measureUsableCanvasInsets,
} from '../../lib/canvasViewport';
import { pickWorkspaceFolder } from '../../lib/tauriBridge';
import { useHaloStore } from '../../store/useHaloStore';
import { AILogo } from '../AILogo';
import { AINode } from './AINode';
import { CanvasAIDock } from './CanvasAIDock';
import { CanvasMiniMap } from './CanvasMiniMap';
import { OutputNode } from './OutputNode';
import { WireEdge } from './WireEdge';

const nodeTypes = {
  aiCard: AINode,
  outputCard: OutputNode,
};

const edgeTypes = {
  wire: WireEdge,
};

function shortFolder(path: string | null): string {
  if (!path) return 'Folder';
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

function Activity() {
  const active = useHaloStore(s => s.nodes.find(n => n.type === 'aiCard' && n.data.status === 'running' && n.data.connectedToWork) ??
    s.nodes.find(n => n.type === 'aiCard' && n.data.status === 'running'));
  const runId = active?.type === 'aiCard' ? active.data.activeRunId : null;
  const running = useHaloStore(s => s.nodes.filter(n =>
    n.type === 'aiCard' && n.data.connectedToWork && n.data.status === 'running').length);
  const phase = useHaloStore(s => runId ? s.runProgress[runId] : undefined);
  const stop = useHaloStore(s => s.stopNodeRun);
  const reviewStart = useHaloStore(s => s.teamProgress?.conversationId === s.activeConversationId
    ? s.teamProgress.started : undefined);
  const since = running && reviewStart !== undefined ? reviewStart : phase?.since;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (since === undefined) return;
    const update = () => setElapsed(Math.floor((Date.now() - since) / 1000));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  if (!phase || active?.type !== 'aiCard') return null;
  return (
    <Panel position="top-right" className="!mr-4 !mt-3.5">
      <div className="halo-glass flex h-10 max-w-[calc(50vw-245px)] items-center gap-2 rounded-full pl-3.5 pr-1.5 text-xs">
        <span className="size-2 shrink-0 rounded-full" style={{ background: active.data.color }} />
        <span role="status" className="truncate font-medium" style={{color:'var(--halo-text-strong)'}}>
          {running > 1 ? `${running} teammates working` : `${active.data.label} · ${phase.label}`}
        </span>
        <span title={running && reviewStart !== undefined ? 'Total team time' : 'Run time'} className="tabular-nums" style={{color: 'var(--halo-muted)'}}>{elapsed}s</span>
        <button type="button" onClick={() => void stop(active.id)} title={running && reviewStart !== undefined ? 'Stop team' : 'Stop current run'}
          className="halo-press flex size-7 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-red-400 hover:bg-red-500/20">
          <Square className="size-3 fill-current" />
        </button>
      </div>
    </Panel>
  );
}

export function CanvasWorkspace({ showHud }: { showHud: boolean }) {
  const resolvedTheme = useHaloStore((s) => s.resolvedTheme);
  const canvasGrid = useHaloStore((s) => s.generalPrefs.canvasGrid);
  const nodes = useHaloStore((s) => s.nodes);
  const edges = useHaloStore((s) => s.edges);
  const wireMode = useHaloStore((s) => s.wireMode);
  const setWireMode = useHaloStore((s) => s.setWireMode);
  const workspacePath = useHaloStore((s) => s.workspacePath);
  const setWorkspacePath = useHaloStore((s) => s.setWorkspacePath);
  const aionEnabled = useHaloStore((s) => s.aionEnabled);
  const setAionEnabled = useHaloStore((s) => s.setAionEnabled);
  const openOutputBrowser = useHaloStore((s) => s.openOutputBrowser);
  const onNodesChange = useHaloStore((s) => s.onNodesChange);
  const onEdgesChange = useHaloStore((s) => s.onEdgesChange);
  const onConnect = useHaloStore((s) => s.onConnect);
  const focusRequest = useHaloStore((s) => s.focusRequest);

  const containerRef = useRef<HTMLDivElement>(null);
  const [rfReady, setRfReady] = useState(false);
  const pendingFitRef = useRef<{
    nodeId?: string;
    fitAll?: boolean;
    immediate?: boolean;
    nonce: number;
  } | null>(focusRequest ?? { fitAll: true, immediate: true, nonce: 0 });
  const lastProcessedNonceRef = useRef<number>(focusRequest?.nonce ?? 0);
  const needsPostMeasureRef = useRef(true);

  const { setViewport } = useReactFlow();
  const nodesInitialized = useNodesInitialized();

  const fitToUsableBounds = useCallback(
    (opts: { nodeId?: string; fitAll?: boolean; duration?: number }): boolean => {
      const container = containerRef.current;
      const viewportWidth = container?.clientWidth || window.innerWidth;
      const viewportHeight = container?.clientHeight || window.innerHeight;
      if (viewportWidth <= 0 || viewportHeight <= 0) {
        return false;
      }

      const { nodes: currentNodes, sidebarOpen } = useHaloStore.getState();
      if (currentNodes.length === 0) {
        return true;
      }

      const targetNodes =
        opts.fitAll || !opts.nodeId
          ? currentNodes
          : currentNodes.filter((n) => n.id === opts.nodeId);
      const nodesToFit = targetNodes.length > 0 ? targetNodes : currentNodes;
      const bounds = getNodesBoundingRect(nodesToFit);
      if (!bounds) {
        return true;
      }

      const insets = measureUsableCanvasInsets({
        sidebarOpen,
        showHud,
        viewportHeight,
      });

      let viewport = computeViewportForBoundsInUsableArea(bounds, {
        viewportWidth,
        viewportHeight,
        insets,
        minZoom: 0.35,
        maxZoom: opts.fitAll ? 1.0 : 1.05,
        paddingPx: 20,
      });

      // When unrelated cards are far away, fit the entire active team. Fitting
      // only Output can hide multiple active reviewers behind the toolbar.
      if (opts.nodeId === 'output' && opts.fitAll && viewport.zoom < 0.8) {
        const team = currentNodes.filter(n => n.type === 'outputCard' || n.data.connectedToWork);
        const rect = getNodesBoundingRect(team);
        if (rect) {
          viewport = computeViewportForBoundsInUsableArea(rect, {
            viewportWidth, viewportHeight, insets, paddingPx: 20, maxZoom: 1,
          });
        }
      }
      const reduced = useHaloStore.getState().generalPrefs.reducedMotion ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      void setViewport(viewport, { duration: reduced ? 0 : opts.duration ?? 280 });
      return true;
    },
    [setViewport, showHud]
  );

  // Queue every new focusRequest (including restore, switch, add, and Fit all)
  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.nonce === lastProcessedNonceRef.current) return;
    lastProcessedNonceRef.current = focusRequest.nonce;
    pendingFitRef.current = focusRequest;
    needsPostMeasureRef.current = !nodesInitialized;
  }, [focusRequest, nodesInitialized]);

  // Execute pending fit after double-rAF so sidebar, HUD, dock, and nodes settle
  useEffect(() => {
    if (!rfReady || !pendingFitRef.current) return;

    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;

    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const req = pendingFitRef.current;
        if (!req) return;
        const ok = fitToUsableBounds({
          nodeId: req.nodeId,
          fitAll: req.fitAll,
          duration: req.immediate ? 0 : 280,
        });
        if (!ok) return;
        if (nodesInitialized) {
          pendingFitRef.current = null;
          needsPostMeasureRef.current = false;
        } else {
          pendingFitRef.current = { ...req, immediate: true };
          needsPostMeasureRef.current = true;
        }
      });
    });

    return () => {
      cancelled = true;
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [rfReady, focusRequest, nodesInitialized, fitToUsableBounds]);

  // Confirm restored/unmeasured nodes fit accurately once React Flow finishes measuring them
  useEffect(() => {
    if (!rfReady || !nodesInitialized || !needsPostMeasureRef.current || !pendingFitRef.current) {
      return;
    }

    let cancelled = false;
    const raf = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const req = pendingFitRef.current;
      if (!req) return;
      const ok = fitToUsableBounds({
        nodeId: req.nodeId,
        fitAll: req.fitAll,
        duration: 0,
      });
      if (ok) {
        pendingFitRef.current = null;
        needsPostMeasureRef.current = false;
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [nodesInitialized, rfReady, fitToUsableBounds]);

  // Retry pending fit if container initially mounted with zero dimensions
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      if (!rfReady || !pendingFitRef.current) return;
      const req = pendingFitRef.current;
      const ok = fitToUsableBounds({
        nodeId: req.nodeId,
        fitAll: req.fitAll,
        duration: req.immediate ? 0 : 280,
      });
      if (ok && nodesInitialized) {
        pendingFitRef.current = null;
        needsPostMeasureRef.current = false;
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [rfReady, nodesInitialized, fitToUsableBounds]);

  const handlePickFolder = async () => {
    const selected = await pickWorkspaceFolder();
    if (selected) setWorkspacePath(selected);
  };

  const gridVariant =
    canvasGrid === 'lines' ? BackgroundVariant.Lines : BackgroundVariant.Dots;
  const gridColor =
    resolvedTheme === 'dark'
      ? canvasGrid === 'lines'
        ? 'rgba(255,255,255,0.04)'
        : '#1B2230'
      : canvasGrid === 'lines'
        ? 'rgba(15,23,42,0.055)'
        : '#CBD5E1';

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 h-screen w-screen"
      style={{ background: 'var(--halo-bg)' }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onInit={() => setRfReady(true)}
        nodesConnectable
        minZoom={0.35}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: 'wire' }}
        connectionLineStyle={{
          stroke: resolvedTheme === 'dark' ? '#38BDF8' : '#0284C7',
          strokeWidth: 2.2,
          strokeDasharray: '6 4',
        }}
      >
        {canvasGrid !== 'none' && (
          <Background
            variant={gridVariant}
            gap={canvasGrid === 'lines' ? 32 : 24}
            size={canvasGrid === 'lines' ? 1 : 1.25}
            color={gridColor}
          />
        )}

        {showHud && (
          <>
            {/* Single compact floating top-center canvas HUD pill */}
            <Panel position="top-center" className="!mt-3.5">
              <div
                data-halo-top-hud="true"
                className="halo-glass halo-slide-down flex h-10 items-center gap-1 rounded-full px-2"
              >
                <button
                  type="button"
                  onClick={() => void handlePickFolder()}
                  title={workspacePath ?? 'Open project folder'}
                  className="halo-press flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium hover:bg-white/7"
                  style={{ color: 'var(--halo-text)' }}
                >
                  <FolderOpen className="h-3.5 w-3.5 opacity-70" />
                  <span className="max-w-[130px] truncate">{shortFolder(workspacePath)}</span>
                </button>

                <div
                  className="mx-1 h-4 w-px"
                  style={{ background: 'var(--halo-border-strong)' }}
                />

                {/* Segmented Auto / Manual wire mode */}
                <div
                  className="flex h-7 items-center rounded-full p-0.5"
                  style={{ background: 'var(--halo-input)' }}
                >
                  <button
                    type="button"
                    onClick={() => setWireMode('auto')}
                    title="Auto Wire: Lead AI routes subtasks automatically"
                    className="halo-press flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium"
                    style={{
                      background: wireMode === 'auto' ? 'var(--halo-surface)' : 'transparent',
                      color: wireMode === 'auto' ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    Auto
                  </button>
                  <button
                    type="button"
                    onClick={() => setWireMode('manual')}
                    title="Manual Wire: drag between ports to connect, hover wire to delete"
                    className="halo-press flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium"
                    style={{
                      background: wireMode === 'manual' ? 'var(--halo-surface)' : 'transparent',
                      color: wireMode === 'manual' ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                    }}
                  >
                    <GitBranch className="h-3 w-3" />
                    Manual
                  </button>
                </div>

                <div
                  className="mx-1 h-4 w-px"
                  style={{ background: 'var(--halo-border-strong)' }}
                />

                <button
                  type="button"
                  onClick={() => setAionEnabled(!aionEnabled)}
                  title="Toggle shared Aion Memory"
                  className={`halo-press flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium ${
                    aionEnabled ? 'halo-cyan-pill' : 'hover:bg-white/7'
                  }`}
                  style={!aionEnabled ? { color: 'var(--halo-muted)' } : undefined}
                >
                  <AILogo brand="aion" size={13} color="#22D3EE" />
                  Aion
                </button>

                <div
                  className="mx-1 h-4 w-px"
                  style={{ background: 'var(--halo-border-strong)' }}
                />

                <button
                  type="button"
                  onClick={() => openOutputBrowser()}
                  title="Open Output Browser (Ctrl+Shift+B)"
                  className="halo-press flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium hover:bg-white/7"
                  style={{ color: 'var(--halo-text)' }}
                >
                  <Globe className="h-3.5 w-3.5 opacity-80" />
                  Browser
                </button>
              </div>
            </Panel>

            <Activity />
            {/* Bottom-center Figma AI icon dock */}
            <CanvasAIDock />

            {/* Bottom-right unified zoom controls + collapsible minimap */}
            <CanvasMiniMap />
          </>
        )}
      </ReactFlow>
    </div>
  );
}
