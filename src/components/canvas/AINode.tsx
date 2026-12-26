import {
  Handle,
  NodeResizer,
  Position,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  ArrowUp,
  ChevronDown,
  ExternalLink,
  Link2,
  Square,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EFFORT_ORDER, useHaloStore } from '../../store/useHaloStore';
import type { AINodeData } from '../../types/halo';
import { AILogo } from '../AILogo';
import { GlowField } from '../GlowField';

type AINodeType = Node<AINodeData, 'aiCard'>;

const EFFORT_SHORT = {
  low: 'Low',
  medium: 'Med',
  high: 'High',
  max: 'Max',
} as const;

export function AINode({ id, data, selected }: NodeProps<AINodeType>) {
  const [replyDraft, setReplyDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  const roleConfigs = useHaloStore((s) => s.roleConfigs);
  const roleConfig = roleConfigs[data.providerId];
  const aiCount = useHaloStore(
    (s) => s.nodes.filter((n) => n.type === 'aiCard').length
  );
  const wireMode = useHaloStore((s) => s.wireMode);
  const sendShortcut = useHaloStore((s) => s.generalPrefs.sendShortcut);
  const setNodeEffort = useHaloStore((s) => s.setNodeEffort);
  const setNodeProvider = useHaloStore((s) => s.setNodeProvider);
  const setNodeConnected = useHaloStore((s) => s.setNodeConnected);
  const closeWindow = useHaloStore((s) => s.closeWindow);
  const updateNodeDraft = useHaloStore((s) => s.updateNodeDraft);
  const submitNodePrompt = useHaloStore((s) => s.submitNodePrompt);
  const stopNodeRun = useHaloStore((s) => s.stopNodeRun);
  const openAppHandoff = useHaloStore((s) => s.openAppHandoff);
  const submitAppReply = useHaloStore((s) => s.submitAppReply);

  useEffect(() => {
    if (!pickerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as globalThis.Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [pickerOpen]);

  const isLead =
    wireMode === 'auto' && data.windowRole === 'lead' && data.connectedToWork;
  const isRunning = data.status === 'running';
  const isWaitingApp = data.status === 'waiting_app';
  const brand = roleConfig?.brand ?? 'custom';
  const aiList = Object.values(roleConfigs);

  return (
    <>
      <NodeResizer
        isVisible={selected}
        minWidth={270}
        minHeight={240}
        lineStyle={{ borderColor: `${data.color}66`, borderWidth: 1 }}
        handleStyle={{
          width: 9,
          height: 9,
          borderRadius: 999,
          background: data.color,
          border: '2px solid var(--halo-handle-ring)',
        }}
      />

      <div
        className="halo-glass halo-window-enter relative flex h-full w-full flex-col rounded-[18px]"
        style={{
          borderColor: isRunning
            ? `${data.color}70`
            : selected
              ? 'var(--halo-border-strong)'
              : 'var(--halo-border)',
          borderStyle: data.connectedToWork ? 'solid' : 'dashed',
          boxShadow: selected
            ? 'var(--halo-shadow-selected)'
            : isRunning
              ? `0 0 0 1px ${data.color}33, var(--halo-shadow)`
              : 'var(--halo-highlight), var(--halo-shadow)',
          transition: 'border-color 180ms ease, box-shadow 180ms ease',
        }}
      >
        {/* Subtle hairline shimmer sweep across top edge while running */}
        {isRunning && (
          <div className="pointer-events-none absolute top-0 right-3 left-3 h-[2px] overflow-hidden rounded-full">
            <div
              className="halo-running-bar h-full w-2/5 rounded-full"
              style={{
                background: `linear-gradient(90deg, transparent, ${data.color}, transparent)`,
              }}
            />
          </div>
        )}
        {/* Clean 4-direction handles so wires never tangle */}
        <Handle
          type="target"
          position={Position.Top}
          id="top-in"
          style={{ backgroundColor: data.color }}
        />
        <Handle
          type="target"
          position={Position.Left}
          id="left-in"
          style={{ backgroundColor: data.color }}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="right-out"
          style={{ backgroundColor: data.color }}
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id="bottom-out"
          style={{ backgroundColor: data.color }}
        />

        {/* Header: AI Switcher + Linked/Solo Toggle + Close */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5"
          style={{ borderBottom: '1px solid var(--halo-border)' }}
        >
          <div className="nodrag relative flex min-w-0 items-center gap-1.5" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              title="Switch which AI runs in this window"
              className="halo-press flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 hover:bg-white/7"
            >
              <AILogo brand={brand} size={15} color={data.color} className="shrink-0" />
              <span
                className="truncate text-[13px] font-semibold tracking-tight"
                style={{ color: 'var(--halo-text-strong)' }}
              >
                {data.label}
              </span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 opacity-60 transition-transform duration-150 ${
                  pickerOpen ? 'rotate-180' : ''
                }`}
                style={{ color: 'var(--halo-muted)' }}
              />
            </button>

            {isLead && (
              <span
                className="shrink-0 text-[10px] font-medium"
                style={{ color: data.color }}
              >
                Lead
              </span>
            )}

            {/* Popover AI switcher */}
            {pickerOpen && (
              <div
                className="halo-pop-tl absolute top-full left-0 z-50 mt-1.5 w-44 rounded-xl p-1 shadow-2xl"
                style={{
                  background: 'var(--halo-panel-solid)',
                  border: '1px solid var(--halo-border-strong)',
                }}
              >
                {aiList.map((cfg) => {
                  const active = cfg.id === data.providerId;
                  return (
                    <button
                      key={cfg.id}
                      type="button"
                      onClick={() => {
                        setNodeProvider(id, cfg.id);
                        setPickerOpen(false);
                      }}
                      className="halo-press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/8"
                      style={{
                        background: active ? 'var(--halo-chip-bg)' : 'transparent',
                        color: active ? 'var(--halo-text-strong)' : 'var(--halo-text)',
                      }}
                    >
                      <AILogo brand={cfg.brand} size={14} color={cfg.color} />
                      <span className="truncate font-medium">{cfg.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="nodrag flex shrink-0 items-center gap-1">
            <div
              className="flex items-center rounded-full p-0.5"
              style={{
                background: 'var(--halo-input)',
                border: '1px solid var(--halo-border)',
              }}
            >
              <button
                type="button"
                onClick={() => setNodeConnected(id, true)}
                title="Work Together with your team & shared Output"
                className={`halo-press flex h-5 items-center gap-1 rounded-full px-1.5 text-[10px] font-medium ${
                  data.connectedToWork ? 'halo-cyan-pill' : ''
                }`}
                style={
                  !data.connectedToWork
                    ? { color: 'var(--halo-muted)' }
                    : undefined
                }
              >
                <Link2 className="h-2.5 w-2.5" />
                Together
              </button>
              <button
                type="button"
                onClick={() => setNodeConnected(id, false)}
                title="Keep this window Separate as an independent chat"
                className="halo-press flex h-5 items-center gap-1 rounded-full px-1.5 text-[10px] font-medium"
                style={{
                  background: !data.connectedToWork ? 'var(--halo-surface)' : 'transparent',
                  color: !data.connectedToWork ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                }}
              >
                <Unlink className="h-2.5 w-2.5" />
                Separate
              </button>
            </div>

            {aiCount > 1 && (
              <button
                type="button"
                onClick={() => closeWindow(id)}
                title="Close window"
                className="halo-press flex h-6 w-6 items-center justify-center rounded-full hover:bg-red-500/15 hover:text-red-400"
                style={{ color: 'var(--halo-muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Expanding scrollable transcript */}
        <div className="nodrag nowheel min-h-0 flex-1 space-y-2 overflow-y-auto px-3.5 py-3 text-xs">
          {data.messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-4 text-center">
              <p
                className="m-0 text-[11px]"
                style={{ color: 'var(--halo-subtle)' }}
              >
                {roleConfig?.connectionKind === 'app'
                  ? `Opens ${data.label} for reply handoff`
                  : isLead
                    ? 'Lead · splits work with your team & Output'
                    : data.connectedToWork
                      ? 'Working together with your team & Output'
                      : 'Separate chat · stays independent'}
              </p>
            </div>
          ) : (
            data.messages.map((msg) => (
              <div
                key={msg.id}
                className={`halo-msg-enter rounded-xl px-3 py-2 leading-relaxed ${
                  msg.role === 'error'
                    ? 'border border-red-500/30 bg-red-500/10 text-red-400'
                    : ''
                }`}
                style={
                  msg.role === 'user'
                    ? {
                        background: 'var(--halo-msg-user-bg)',
                        color: 'var(--halo-text-strong)',
                      }
                    : msg.role === 'error'
                      ? undefined
                      : {
                          background: 'var(--halo-msg-assistant-bg)',
                          border: '1px solid var(--halo-border)',
                          color: 'var(--halo-text)',
                        }
                }
              >
                <p className="m-0 whitespace-pre-wrap break-words">
                  {msg.text}
                  {msg.streaming && <span className="halo-stream-cursor" aria-hidden="true" />}
                </p>
              </div>
            ))
          )}

          {isRunning && (
            <div
              className="halo-msg-enter flex items-center gap-2 px-1 text-[10.5px] font-medium"
              style={{ color: data.color }}
            >
              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                <span
                  className="halo-thinking-dot h-1.5 w-1.5 rounded-full"
                  style={{ background: data.color, animationDelay: '0ms' }}
                />
                <span
                  className="halo-thinking-dot h-1.5 w-1.5 rounded-full"
                  style={{ background: data.color, animationDelay: '140ms' }}
                />
                <span
                  className="halo-thinking-dot h-1.5 w-1.5 rounded-full"
                  style={{ background: data.color, animationDelay: '280ms' }}
                />
              </span>
              <span>Running with {EFFORT_SHORT[data.effort]} effort...</span>
            </div>
          )}
        </div>

        {/* App / Web Handoff panel */}
        {isWaitingApp && (
          <div
            className="nodrag shrink-0 space-y-2 px-3 pb-2 pt-2"
            style={{ borderTop: '1px solid var(--halo-border)' }}
          >
            <button
              type="button"
              onClick={() => void openAppHandoff(id)}
              className="halo-cyan-pill halo-press flex h-7 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium"
            >
              <ExternalLink className="h-3 w-3" />
              Copy Prompt & Open {data.label}
            </button>
            <textarea
              rows={2}
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              placeholder={`Paste ${data.label}'s reply...`}
              className="halo-input w-full resize-none rounded-lg px-2.5 py-1.5 text-[11px]"
            />
            <button
              type="button"
              disabled={!replyDraft.trim()}
              onClick={() => {
                const text = replyDraft;
                setReplyDraft('');
                void submitAppReply(id, text);
              }}
              className="halo-btn-ghost halo-press h-7 w-full rounded-lg text-[11px] font-medium disabled:opacity-40"
            >
              Send Reply
            </button>
          </div>
        )}

        {/* Composer + Always-visible Effort Selector */}
        <div
          className="nodrag shrink-0 space-y-2 p-2.5"
          style={{ borderTop: '1px solid var(--halo-border)' }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitNodePrompt(id);
            }}
          >
            <GlowField variant="compact" active={isRunning}>
              <div className="flex items-center gap-1.5 py-1 pl-3.5 pr-1">
                <input
                  type="text"
                  value={data.draft}
                  onChange={(e) => updateNodeDraft(id, e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      sendShortcut === 'ctrl_enter' &&
                      !e.ctrlKey &&
                      !e.metaKey
                    ) {
                      e.preventDefault();
                    }
                  }}
                  placeholder={
                    sendShortcut === 'ctrl_enter'
                      ? `Ask ${data.label} (Ctrl+Enter)`
                      : `Ask ${data.label}...`
                  }
                  disabled={isRunning}
                  className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
                  style={{ color: 'var(--halo-text-strong)' }}
                />
                {isRunning ? (
                  <button
                    type="button"
                    onClick={() => void stopNodeRun(id)}
                    title="Stop run"
                    className="halo-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-400 hover:bg-red-500/25"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!data.draft.trim()}
                    title="Send prompt"
                    className="halo-press halo-arrow-nudge flex h-7 w-7 shrink-0 items-center justify-center rounded-full disabled:opacity-30"
                    style={{
                      background: data.draft.trim()
                        ? 'linear-gradient(135deg, #FF7B54 0%, #9F67FF 55%, #4E8CFF 100%)'
                        : 'var(--halo-chip-active-bg)',
                      color: data.draft.trim() ? '#FFFFFF' : 'var(--halo-muted)',
                    }}
                  >
                    <ArrowUp className="halo-nudge-up h-3.5 w-3.5 stroke-[2.4]" />
                  </button>
                )}
              </div>
            </GlowField>
          </form>

          {/* Always-visible per-window Effort bar */}
          <div className="flex items-center justify-between px-1">
            <span
              className="text-[10px] font-medium"
              style={{ color: 'var(--halo-subtle)' }}
            >
              Effort
            </span>
            <div
              className="flex items-center rounded-full p-0.5"
              style={{
                background: 'var(--halo-input)',
                border: '1px solid var(--halo-border)',
              }}
            >
              {EFFORT_ORDER.map((level) => {
                const active = data.effort === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setNodeEffort(id, level)}
                    className="halo-press rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={{
                      background: active ? 'var(--halo-surface)' : 'transparent',
                      color: active ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                    }}
                  >
                    {EFFORT_SHORT[level]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
