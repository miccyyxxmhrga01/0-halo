import { useEffect } from 'react';
import {
  Background,
  BackgroundVariant,
  Panel,
  ReactFlow,
  useReactFlow,
} from '@xyflow/react';
import { FolderOpen, GitBranch, Sparkles } from 'lucide-react';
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
  const onNodesChange = useHaloStore((s) => s.onNodesChange);
  const onEdgesChange = useHaloStore((s) => s.onEdgesChange);
  const onConnect = useHaloStore((s) => s.onConnect);
  const focusRequest = useHaloStore((s) => s.focusRequest);

  const { fitView } = useReactFlow();

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.fitAll) {
      void fitView({
        duration: 320,
        padding: 0.24,
        maxZoom: 1.0,
      });
      return;
    }
    void fitView({
      nodes: [{ id: focusRequest.nodeId }],
      duration: 320,
      padding: 0.45,
      maxZoom: 1.05,
    });
  }, [focusRequest, fitView]);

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
        nodesConnectable
        fitView
        fitViewOptions={{ padding: 0.38, maxZoom: 1.05 }}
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
              <div className="halo-glass halo-slide-down flex h-10 items-center gap-1 rounded-full px-2">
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
              </div>
            </Panel>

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
