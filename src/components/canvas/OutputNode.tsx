import {
  Handle,
  NodeResizer,
  Position,
  useReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { Maximize2, Play, X } from 'lucide-react';
import { useState } from 'react';
import { useHaloStore } from '../../store/useHaloStore';
import type { OutputNodeData } from '../../types/halo';

type OutputNodeType = Node<OutputNodeData, 'outputCard'>;

export function OutputNode({ id, data, selected }: NodeProps<OutputNodeType>) {
  const [inlineTab, setInlineTab] = useState<'answer' | 'play'>('answer');
  const { fitView } = useReactFlow();
  const setOutputExpanded = useHaloStore((s) => s.setOutputExpanded);
  const closeWindow = useHaloStore((s) => s.closeWindow);

  const handleExpand = () => {
    void fitView({ nodes: [{ id }], duration: 300, padding: 0.35 });
    setOutputExpanded(true, inlineTab === 'play' ? 'preview' : 'answer');
  };

  return (
    <>
      <NodeResizer
        isVisible={selected}
        minWidth={340}
        minHeight={190}
        lineStyle={{ borderColor: 'rgba(16,185,129,0.55)', borderWidth: 1 }}
        handleStyle={{
          width: 9,
          height: 9,
          borderRadius: 999,
          background: '#10B981',
          border: '2px solid var(--halo-handle-ring)',
        }}
      />

      <div
        className="halo-glass halo-window-enter flex h-full w-full flex-col rounded-[18px]"
        style={{
          borderColor: selected ? 'var(--halo-border-strong)' : 'var(--halo-border)',
          boxShadow: selected
            ? 'var(--halo-shadow-selected)'
            : 'var(--halo-highlight), var(--halo-shadow)',
          transition: 'border-color 180ms ease, box-shadow 180ms ease',
        }}
      >
        <Handle
          type="target"
          position={Position.Top}
          id="top-in"
          style={{ backgroundColor: data.hasOutput ? '#10B981' : 'var(--halo-muted)' }}
        />

        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-2.5"
          style={{ borderBottom: '1px solid var(--halo-border)' }}
        >
          <div className="flex items-center gap-2">
            <span
              key={data.hasOutput ? 'ready' : 'wait'}
              className={`h-2 w-2 rounded-full ${data.hasOutput ? 'halo-badge-pop' : ''}`}
              style={{
                backgroundColor: data.hasOutput ? '#10B981' : 'var(--halo-subtle)',
              }}
            />
            <span
              className="text-[13px] font-semibold tracking-tight"
              style={{ color: 'var(--halo-text-strong)' }}
            >
              {data.title}
            </span>
            {data.savedToAion && (
              <span className="halo-cyan-pill halo-badge-pop rounded-full px-2 py-0.5 text-[10px] font-medium">
                Saved
              </span>
            )}
          </div>

          <div className="nodrag flex items-center gap-1">
            {data.previewHtml && (
              <div
                className="flex rounded-full p-0.5"
                style={{
                  background: 'var(--halo-input)',
                  border: '1px solid var(--halo-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setInlineTab('answer')}
                  className="halo-press rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background:
                      inlineTab === 'answer' ? 'var(--halo-surface)' : 'transparent',
                    color:
                      inlineTab === 'answer'
                        ? 'var(--halo-text-strong)'
                        : 'var(--halo-muted)',
                  }}
                >
                  Text
                </button>
                <button
                  type="button"
                  onClick={() => setInlineTab('play')}
                  className="halo-press flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background:
                      inlineTab === 'play' ? 'var(--halo-accent-cyan-bg)' : 'transparent',
                    color:
                      inlineTab === 'play'
                        ? 'var(--halo-accent-cyan-text)'
                        : 'var(--halo-muted)',
                  }}
                >
                  <Play className="h-2.5 w-2.5" />
                  Play
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleExpand}
              title="Expand Output"
              className="halo-btn-ghost halo-press flex h-6 items-center gap-1 rounded-full px-2 text-[10.5px] font-medium"
            >
              <Maximize2 className="h-3 w-3" />
              Expand
            </button>

            <button
              type="button"
              onClick={() => closeWindow(id)}
              title="Close Output"
              className="halo-press flex h-6 w-6 items-center justify-center rounded-full hover:bg-red-500/15 hover:text-red-400"
              style={{ color: 'var(--halo-muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Expanding body (live text or inline playable preview) */}
        <div className="nodrag nowheel min-h-0 flex-1 overflow-auto">
          {inlineTab === 'play' && data.previewHtml ? (
            <iframe
              title="0 - Halo Inline Output Preview"
              sandbox="allow-scripts"
              srcDoc={data.previewHtml}
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <div className="p-4">
              {!data.hasOutput ? (
                <p
                  className="m-0 text-xs leading-relaxed"
                  style={{ color: 'var(--halo-subtle)' }}
                >
                  Waiting for linked AI results...
                </p>
              ) : (
                <div
                  className="whitespace-pre-wrap break-words text-xs leading-relaxed"
                  style={{ color: 'var(--halo-text)' }}
                >
                  {data.answerMarkdown}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
