import { MiniMap, Panel, useReactFlow, useViewport } from '@xyflow/react';
import { Map, Minus, Plus, Scan } from 'lucide-react';
import { useState } from 'react';
import { useHaloStore } from '../../store/useHaloStore';

export function CanvasMiniMap() {
  const showMiniMapPref = useHaloStore((s) => s.generalPrefs.showMiniMap);
  const updateGeneralPrefs = useHaloStore((s) => s.updateGeneralPrefs);
  const resolvedTheme = useHaloStore((s) => s.resolvedTheme);
  const requestFitAll = useHaloStore((s) => s.requestFitAll);
  const [hoverZoom, setHoverZoom] = useState(false);

  const { zoomIn, zoomOut, zoomTo } = useReactFlow();
  const { zoom } = useViewport();

  const zoomPercent = Math.round(zoom * 100);

  return (
    <Panel position="bottom-right" className="!m-4">
      <div className="halo-minimap-card halo-slide-up flex flex-col">
        {showMiniMapPref && (
          <div
            className="halo-pop-br"
            style={{
              width: 212,
              height: 118,
              background: resolvedTheme === 'dark' ? '#0A0D14' : '#EEF2F7',
              borderBottom: '1px solid var(--halo-border)',
            }}
          >
            <MiniMap
              pannable
              zoomable
              style={{ width: 212, height: 118 }}
              nodeBorderRadius={8}
              nodeStrokeWidth={2}
              nodeStrokeColor={() =>
                resolvedTheme === 'dark' ? 'rgba(255,255,255,0.2)' : 'rgba(15,23,42,0.16)'
              }
              nodeColor={(node) => {
                if (node.type === 'outputCard') {
                  const hasOutput = (node.data as { hasOutput?: boolean })?.hasOutput;
                  if (hasOutput) return '#10B981';
                  return resolvedTheme === 'dark' ? '#475569' : '#94A3B8';
                }
                return (node.data as { color?: string })?.color ?? '#64748B';
              }}
              maskColor={
                resolvedTheme === 'dark'
                  ? 'rgba(8, 10, 15, 0.62)'
                  : 'rgba(245, 247, 250, 0.68)'
              }
              maskStrokeColor={
                resolvedTheme === 'dark' ? 'rgba(34,211,238,0.5)' : 'rgba(14,116,144,0.48)'
              }
              maskStrokeWidth={1.5}
            />
          </div>
        )}

        {/* Unified compact navigator bar */}
        <div className="flex h-8 items-center justify-between gap-0.5 px-1.5">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => void zoomOut({ duration: 180 })}
              title="Zoom out"
              className="halo-press flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/8"
              style={{ color: 'var(--halo-muted)' }}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void zoomTo(1, { duration: 220 })}
              onMouseEnter={() => setHoverZoom(true)}
              onMouseLeave={() => setHoverZoom(false)}
              title="Reset zoom to 100%"
              className="halo-press h-6 min-w-[44px] rounded-md px-1 font-mono text-[10px] font-medium hover:bg-white/8"
              style={{ color: hoverZoom ? 'var(--halo-text-strong)' : 'var(--halo-text)' }}
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => void zoomIn({ duration: 180 })}
              title="Zoom in"
              className="halo-press flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/8"
              style={{ color: 'var(--halo-muted)' }}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            className="mx-1 h-3.5 w-px"
            style={{ background: 'var(--halo-border-strong)' }}
          />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => requestFitAll()}
              title="Fit all cards"
              className="halo-press flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/8"
              style={{ color: 'var(--halo-muted)' }}
            >
              <Scan className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateGeneralPrefs({ showMiniMap: !showMiniMapPref })}
              title={showMiniMapPref ? 'Hide minimap' : 'Show minimap'}
              className="halo-press flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/8"
              style={{
                color: showMiniMapPref ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                background: showMiniMapPref ? 'var(--halo-chip-bg)' : 'transparent',
              }}
            >
              <Map className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Panel>
  );
}
