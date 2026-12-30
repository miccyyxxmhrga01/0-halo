import { CompactMarkdown } from '../CompactMarkdown';
import {
  Handle,
  NodeResizer,
  Position,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { ExternalLink, Globe, Maximize2, Play, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { extractUrls, parseMessageSegments } from '../../lib/orchestratorUtils';
import { openExternalTarget } from '../../lib/tauriBridge';
import { retryLeadName, useHaloStore } from '../../store/useHaloStore';
import type { OutputNodeData } from '../../types/halo';
import { MediaImage } from '../MediaImage';

type OutputNodeType = Node<OutputNodeData, 'outputCard'>;

function shortUrlLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const raw = `${parsed.host}${path}`;
    return raw.length > 28 ? `${raw.slice(0, 27)}…` : raw;
  } catch {
    return url.length > 28 ? `${url.slice(0, 27)}…` : url;
  }
}

export function OutputNode({ id, data, selected }: NodeProps<OutputNodeType>) {
  const busy = useHaloStore(s => s.nodes.some(n => n.type === 'aiCard' && n.data.connectedToWork && n.data.status === 'running'));
  const review = useHaloStore(s => s.teamProgress?.conversationId === s.activeConversationId ? s.teamProgress : undefined);
  const retryName = useHaloStore(retryLeadName);
  const retryLastReview = useHaloStore(s => s.retryLastReview);
  const skipWorker = useHaloStore(s => s.skipWorker);
  const hasWorkspace = useHaloStore(s => !!s.workspacePath);
  const received = review?.workers.filter(w => w.status === 'Received').length ?? 0;
  const pending = review?.workers.some(w => w.status === 'Queued' || w.status === 'Working');
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [review?.started, data.answerMarkdown]);
  const [inlineTab, setInlineTab] = useState<'answer' | 'play'>('answer');
  const setOutputExpanded = useHaloStore((s) => s.setOutputExpanded);
  const openOutputBrowser = useHaloStore((s) => s.openOutputBrowser);
  const closeWindow = useHaloStore((s) => s.closeWindow);

  const segments = data.hasOutput ? parseMessageSegments(data.answerMarkdown) : [];
  const urls = data.hasOutput ? extractUrls(data.answerMarkdown).slice(0, 3) : [];

  const handleExpand = () => {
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

          <div className="nodrag nopan flex items-center gap-1"
            onPointerDown={event => event.stopPropagation()}
            onMouseDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}>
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
              onClick={() => openOutputBrowser(urls[0])}
              title="Open Browser in Output"
              className="halo-btn-ghost halo-press flex h-6 items-center gap-1 rounded-full px-2 text-[10.5px] font-medium"
            >
              <Globe className="h-3 w-3" />
              Browser
            </button>

            <button
              type="button"
              onClick={handleExpand}
              aria-label="Expand Output"
              title="Expand Output"
              className="halo-btn-ghost flex h-8 touch-manipulation cursor-pointer items-center gap-1 rounded-full px-3 text-xs font-medium"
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
        <div ref={body} className="nodrag nowheel min-h-0 flex-1 overflow-auto">
          {review && (
            <div role="status" className="sticky top-0 z-10 space-y-2 px-4 py-3 text-xs"
              style={{ background: 'var(--halo-input)', color: 'var(--halo-text)', borderBottom: '1px solid var(--halo-border)' }}>
              <div className="font-medium" style={{ color: 'var(--halo-text-strong)' }}>
                Replies received {received}/{review.workers.length} · {review.lead} {pending ? 'reviews next' : 'is reviewing'}
              </div>
              {review.workers.map(worker => (
                <div key={worker.nodeId} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate">{worker.name}</span>
                  {worker.status === 'Working' && (
                    <button type="button"
                      aria-label={`Skip ${worker.name} and continue`}
                      title="Cancel only this worker and continue. Existing file edits will remain."
                      className="halo-press rounded-md px-2 py-1 text-xs hover:underline"
                      style={{ color: 'var(--halo-accent-cyan-text)', background: 'var(--halo-chip-bg)' }}
                      onClick={() => void skipWorker(worker.nodeId)}>Skip</button>
                  )}
                  <span style={{ color: worker.status === 'Received' ? 'var(--halo-accent-cyan-text)' : 'var(--halo-text)' }}>{worker.status}</span>
                </div>
              ))}
              {data.hasOutput && <div style={{ color: 'var(--halo-muted)' }}>Previous answer below</div>}
            </div>
          )}
          {!review && busy && data.hasOutput && (
            <div className="sticky top-0 z-10 px-4 py-1.5 text-xs font-medium"
              style={{ background: 'var(--halo-input)', color: 'var(--halo-accent-cyan-text)' }}>
              Updating · Showing previous answer
            </div>
          )}
          {inlineTab === 'play' && data.previewHtml ? (
            <iframe
              title="0 - Halo Inline Output Preview"
              sandbox="allow-scripts"
              srcDoc={data.previewHtml}
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <div className="p-4">
              {!data.hasOutput ? review ? null : (
                <p
                  className="m-0 text-xs leading-relaxed"
                  style={{ color: 'var(--halo-subtle)' }}
                >
                  {data.trace.at(-1)?.summary === 'Stopped by user' || data.trace.at(-1)?.summary === 'Review stopped by user'
                    ? 'Review stopped. Check the lead draft before restarting.'
                    : 'Waiting for linked AI results…'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {!busy && retryName && (
                    <div className="space-y-1 text-xs" style={{ color: 'var(--halo-text)' }}>
                      <button type="button" onClick={() => void retryLastReview()}
                        className="halo-press rounded-lg px-2.5 py-1.5 font-medium hover:underline"
                        style={{ color: 'var(--halo-accent-cyan-text)', background: 'var(--halo-chip-bg)' }}>
                        Retry review with {retryName}
                      </button>
                      <p>Reuses the request and saved replies. Switch the lead card to choose another AI.</p>
                    </div>
                  )}
                  {!busy && !review && data.review && (
                    <button type="button" onClick={() => setOutputExpanded(true, 'trace')}
                      className="halo-press rounded-lg px-2.5 py-1.5 text-xs font-medium hover:underline"
                      style={{ color: 'var(--halo-accent-cyan-text)', background: 'var(--halo-chip-bg)' }}>
                      {data.review.received}/{data.review.total} {data.review.total === 1 ? 'reply' : 'replies'} · {data.review.seconds}s · View trace
                    </button>
                  )}
                  {!busy && !review && hasWorkspace && (
                    <button type="button" onClick={() => setOutputExpanded(true, 'changes')}
                      className="halo-press ml-1 rounded-lg px-2.5 py-1.5 text-xs font-medium hover:underline"
                      style={{ color: 'var(--halo-text)', background: 'var(--halo-chip-bg)' }}>
                      View changes
                    </button>
                  )}
                  {segments.map((seg, idx) =>
                    seg.type === 'text' ? (
                      <CompactMarkdown key={`t-${idx}`} text={seg.text} />
                    ) : (
                      <MediaImage
                        key={`img-${seg.src}`}
                        src={seg.src}
                        alt={seg.alt}
                        compact
                      />
                    )
                  )}

                  {urls.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {urls.map((url) => (
                        <div
                          key={url}
                          className="inline-flex max-w-full items-center overflow-hidden rounded-full"
                          style={{
                            background: 'var(--halo-chip-bg)',
                            border: '1px solid var(--halo-border)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => openOutputBrowser(url)}
                            title={`Open ${url} in Output Browser`}
                            className="halo-press flex min-w-0 items-center gap-1 py-0.5 pl-2 pr-1.5 text-[10.5px] font-medium hover:bg-white/8"
                            style={{ color: 'var(--halo-accent-cyan-text)' }}
                          >
                            <Globe className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{shortUrlLabel(url)}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void openExternalTarget(url)}
                            title="Go to Browser"
                            aria-label={`Open ${url} in system browser`}
                            className="halo-press flex items-center justify-center py-0.5 pl-1 pr-1.5 hover:bg-white/8"
                            style={{
                              borderLeft: '1px solid var(--halo-border)',
                              color: 'var(--halo-muted)',
                            }}
                          >
                            <ExternalLink className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
