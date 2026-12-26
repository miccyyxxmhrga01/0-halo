import {
  EdgeLabelRenderer,
  getBezierPath,
  Position,
  type EdgeProps,
} from '@xyflow/react';
import { X } from 'lucide-react';
import { useState } from 'react';
import { useHaloStore } from '../../store/useHaloStore';
import type { HaloEdge } from '../../types/halo';

function getArrowPoints(x: number, y: number, position: Position): string {
  // Small crisp triangle socket pointing INTO the target handle
  const size = 5.5;
  const half = 4.2;
  switch (position) {
    case Position.Left:
      return `${x - 1},${y} ${x - size - 1},${y - half} ${x - size - 1},${y + half}`;
    case Position.Right:
      return `${x + 1},${y} ${x + size + 1},${y - half} ${x + size + 1},${y + half}`;
    case Position.Bottom:
      return `${x},${y + 1} ${x - half},${y + size + 1} ${x + half},${y + size + 1}`;
    case Position.Top:
    default:
      return `${x},${y - 1} ${x - half},${y - size - 1} ${x + half},${y - size - 1}`;
  }
}

export function WireEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<HaloEdge>) {
  const [hovered, setHovered] = useState(false);
  const theme = useHaloStore((s) => s.resolvedTheme);
  const nodes = useHaloStore((s) => s.nodes);
  const removeEdge = useHaloStore((s) => s.removeEdge);

  const isDark = theme === 'dark';
  const isHandoff = data?.kind === 'handoff';
  const isActive = Boolean(data?.active);

  const srcNode = nodes.find((n) => n.id === source);
  const tgtNode = nodes.find((n) => n.id === target);

  const sourceColor =
    srcNode?.type === 'aiCard'
      ? srcNode.data.color
      : data?.color ?? '#38BDF8';
  const targetColor =
    tgtNode?.type === 'aiCard'
      ? tgtNode.data.color
      : tgtNode?.type === 'outputCard'
        ? '#10B981'
        : data?.color ?? '#38BDF8';

  const gradId = `halo-wire-grad-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const isZeroLen = Math.abs(targetX - sourceX) < 1 && Math.abs(targetY - sourceY) < 1;
  const x2 = isZeroLen ? sourceX + 1 : targetX;

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: isHandoff ? 0.42 : 0.36,
  });

  const midStopColor = isDark ? '#F1F5F9' : '#334155';
  const arrowPoints = getArrowPoints(targetX, targetY, targetPosition);

  return (
    <g
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="cursor-pointer"
    >
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1={sourceX}
          y1={sourceY}
          x2={x2}
          y2={targetY}
        >
          <stop offset="0%" stopColor={sourceColor} />
          <stop offset="50%" stopColor={isActive ? '#FFFFFF' : midStopColor} stopOpacity={isActive ? 0.95 : 0.65} />
          <stop offset="100%" stopColor={targetColor} />
        </linearGradient>
      </defs>

      {/* Wide invisible hit target for easy hover & click */}
      <path d={edgePath} fill="none" stroke="transparent" strokeWidth={20} />

      {/* Layer 1: Soft ambient under-glow */}
      <path
        d={edgePath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth={isActive ? 11 : hovered || selected ? 8.5 : 6}
        strokeLinecap="round"
        style={{
          opacity: isDark
            ? isActive
              ? 0.28
              : hovered || selected
                ? 0.22
                : 0.13
            : isActive
              ? 0.2
              : hovered || selected
                ? 0.16
                : 0.09,
          transition: 'opacity 180ms ease, stroke-width 180ms ease',
        }}
      />

      {/* Layer 2: Crisp continuous fiber-optic core rail */}
      <path
        id={id}
        d={edgePath}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth={isActive ? 2.6 : hovered || selected ? 2.4 : 2.0}
        strokeLinecap="round"
        style={{
          opacity: isDark
            ? isActive || selected || hovered
              ? 0.96
              : 0.8
            : isActive || selected || hovered
              ? 0.92
              : 0.76,
          transition: 'opacity 180ms ease, stroke-width 180ms ease',
        }}
      />

      {/* Layer 3: Length-normalized flowing light pulse */}
      <path
        d={edgePath}
        pathLength={100}
        fill="none"
        className={isActive ? 'halo-wire-pulse-active' : 'halo-wire-pulse-idle'}
        stroke={isActive ? '#FFFFFF' : `url(#${gradId})`}
        strokeWidth={isActive ? 2.8 : 2.1}
        strokeLinecap="round"
        style={{
          opacity: isActive ? 0.95 : isDark ? 0.55 : 0.7,
        }}
      />

      {/* Source connector plug dot */}
      <circle
        cx={sourceX}
        cy={sourceY}
        r={3.4}
        fill={sourceColor}
        stroke="var(--halo-handle-ring)"
        strokeWidth={1.5}
      />

      {/* Target directional socket arrow */}
      <polygon
        points={arrowPoints}
        fill={targetColor}
        stroke="var(--halo-handle-ring)"
        strokeWidth={0.8}
        strokeLinejoin="round"
      />

      {/* Refined hover / selected midpoint pill */}
      {(hovered || selected) && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan halo-pop-center pointer-events-auto flex items-center gap-1 rounded-full py-0.5 pl-2 pr-1 text-[10px] font-medium shadow-md"
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              background: 'var(--halo-surface)',
              border: '1px solid var(--halo-border-strong)',
              color: 'var(--halo-text)',
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: targetColor }}
            />
            <span>{isHandoff ? 'Team' : 'Output'}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeEdge(id);
              }}
              title="Remove wire"
              className="halo-press ml-0.5 flex h-4 w-4 items-center justify-center rounded-full hover:bg-red-500/20 hover:text-red-400"
              style={{ color: 'var(--halo-muted)' }}
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
}
