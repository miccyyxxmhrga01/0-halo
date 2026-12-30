import { CompactMarkdown } from '../CompactMarkdown';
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
  Globe,
  Link2,
  Square,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { extractUrls, parseMessageSegments, parseDelegations, sanitizeFinalAnswer } from '../../lib/orchestratorUtils';
import { openExternalTarget } from '../../lib/tauriBridge';
import { EFFORT_ORDER, FULL_TEAM, LEAD_ONLY, fullTeam, namedTeam, restrictsHandoff, resolveEffectiveMode, routedModel, useHaloStore } from '../../store/useHaloStore';
import type { AINodeData } from '../../types/halo';
import { AILogo } from '../AILogo';
import { GlowField } from '../GlowField';
import { MediaImage } from '../MediaImage';

function shortUrlLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const raw = `${parsed.host}${path}`;
    return raw.length > 26 ? `${raw.slice(0, 25)}…` : raw;
  } catch {
    return url.length > 26 ? `${url.slice(0, 25)}…` : url;
  }
}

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
  const openOutputBrowser = useHaloStore((s) => s.openOutputBrowser);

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
  const via = routedModel(roleConfig);
  const openSettings = useHaloStore(s => s.setSettingsOpen);
  const brand = roleConfig?.brand ?? 'custom';
  const aiList = Object.values(roleConfigs);
  const keys = useHaloStore(s => s.apiKeys);
  const teammates = aiList.filter(c => c.enabled && c.id !== data.providerId && resolveEffectiveMode(c, keys) !== 'app');
  const team = isLead ? namedTeam(data.draft, teammates) : null;
  const [first, setFirst] = useState('');
  const peers = fullTeam(teammates);
  const canChooseTeam = isLead && roleConfig && resolveEffectiveMode(roleConfig, keys) !== 'app' && teammates.length > 0;
  const repeat = first === '@keep-team';
  const usePeers = repeat || first === FULL_TEAM;
  const solo = first === LEAD_ONLY;
  const roster = peers.map(c => [c.id, routedModel(c), c.cliCommand, c.model].join(':')).join('|');
  const chosen = usePeers ? peers : teammates.filter(r => r.id === first);
  const recipients = first ? chosen : team?.members;
  const blocked = !!first && !solo && restrictsHandoff(data.draft);
  const choiceAvailable = canChooseTeam && (solo || chosen.length >= (usePeers ? 2 : 1));
  useEffect(() => {
    if (!choiceAvailable) setFirst('');
  }, [choiceAvailable]);
  const activeChat = useHaloStore(s => s.activeConversationId);
  const teamBusy = useHaloStore(s => s.nodes.some(n => n.type === 'aiCard' && n.data.connectedToWork && n.data.status === 'running'));
  const busy = isRunning || (data.connectedToWork && teamBusy);
  const transcript = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    setFirst('');
    follow.current = true;
  }, [activeChat, data.providerId, isLead, roster]);
  useEffect(() => {
    const el = transcript.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [data.messages, isRunning, activeChat]);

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
              disabled={busy}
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
        <div ref={transcript} onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 32;
        }} className="nodrag nowheel min-h-0 flex-1 space-y-2 overflow-y-auto px-3.5 py-3 text-[13px]">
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
            data.messages.map((msg) => {
              const routed = isLead && msg.role === 'assistant' ? parseDelegations(msg.text) : [];
              const display = routed.length ? sanitizeFinalAnswer(msg.text) : msg.text;
              const cancelled = msg.role === 'error' && /^(Stopped|Skipped) by user\.?$/.test(msg.text);
              const segments = msg.role === 'error' ? [] : parseMessageSegments(display);
              let lastTextIdx = -1;
              for (let i = segments.length - 1; i >= 0; i -= 1) {
                if (segments[i].type === 'text') {
                  lastTextIdx = i;
                  break;
                }
              }
              const urls =
                msg.role === 'assistant' || msg.role === 'system'
                  ? extractUrls(display).slice(0, 3)
                  : [];

              return (
                <div
                  key={msg.id}
                  className={`halo-msg-enter rounded-xl px-3 py-2 leading-relaxed ${
                    msg.role === 'error' && !cancelled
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
                  {msg.role === 'error' ? (
                    <>
                      <p className="m-0 whitespace-pre-wrap break-words">{msg.text}</p>
                      {!cancelled && ['claude', 'gemini'].includes(data.providerId) && (
                        <button type="button" className="mt-1 text-xs font-semibold underline"
                          onClick={() => openSettings(true, 'connections')}>Manage connections</button>
                      )}
                    </>
                  ) : (
                    <div className="space-y-2">
                      {msg.viaAgy && <div className="truncate text-[10px]" style={{color:'var(--halo-muted)'}}>
                        Via Agy · {msg.viaAgy}
                      </div>}
                      {routed.map((task, i) => (
                        <div key={i} title={task.prompt} className="flex items-center gap-1.5 text-[12px] font-medium"
                          style={{color:'var(--halo-accent-cyan-text)'}}>
                          <Link2 className="size-3.5" /> Sent to {roleConfigs[task.to]?.name ?? task.to}
                        </div>
                      ))}
                      {segments.map((seg, idx) =>
                        seg.type === 'text' ? (
                          <div key={`t-${idx}`} className="min-w-0">
                            {msg.role === 'assistant' ? <CompactMarkdown text={seg.text} /> :
                              <p className="m-0 whitespace-pre-wrap break-words">{seg.text}</p>}
                            {msg.streaming && idx === lastTextIdx && (
                              <span className="halo-stream-cursor" aria-hidden="true" />
                            )}
                          </div>
                        ) : (
                          <MediaImage
                            key={`img-${seg.src}`}
                            src={seg.src}
                            alt={seg.alt}
                            compact
                          />
                        )
                      )}
                      {msg.streaming && lastTextIdx === -1 && (
                        <span className="halo-stream-cursor" aria-hidden="true" />
                      )}
                    </div>
                  )}

                  {urls.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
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
              );
            })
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
              <span>{via ? 'Running via Antigravity…' : `Running with ${EFFORT_SHORT[data.effort]} effort...`}</span>
            </div>
          )}
        </div>

        {/* App / Web Handoff panel */}
        {isWaitingApp && (
          <div
            className="nodrag shrink-0 space-y-2 px-3 pb-2 pt-2"
            style={{ borderTop: '1px solid var(--halo-border)' }}
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void openAppHandoff(id)}
                className="halo-cyan-pill halo-press flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-medium"
              >
                <Globe className="h-3 w-3 shrink-0" />
                <span className="truncate">Copy Prompt & Open in Output</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void openExternalTarget(roleConfig?.appUrl ?? 'https://chatgpt.com')
                }
                title="Go to Browser"
                className="halo-btn-ghost halo-press flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[10.5px] font-medium"
              >
                <ExternalLink className="h-3 w-3" />
                Go to Browser
              </button>
            </div>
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
          <form className="nodrag nopan"
            onPointerDown={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (busy || blocked || !data.draft.trim()) return;
              follow.current = true;
              if (first && !choiceAvailable) return;
              void submitNodePrompt(id, repeat ? FULL_TEAM : first || undefined);
              if (!repeat) setFirst('');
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
                    title={data.connectedToWork && teamBusy ? 'Stop team run' : 'Stop run'}
                    className="halo-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-400 hover:bg-red-500/25"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={busy || blocked || !data.draft.trim()}
                    title={busy ? 'Team is working' : blocked ? 'Choose the lead only' :
                      solo ? `Send to ${data.label} only` : recipients
                      ? `Send to ${recipients.map(r => r.name).join(', ')} for ${data.label} to review` : 'Send prompt'}
                    className="halo-arrow-nudge flex size-8 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full disabled:opacity-30"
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
            {blocked && <p role="alert" className="mt-1 text-xs" style={{ color: 'var(--halo-text)' }}>
              Sharing may be restricted. Choose {data.label} only.
            </p>}
          </form>

          {/* Always-visible per-window Effort bar */}
          <div className="flex items-center justify-between px-1">
            {canChooseTeam ? (
              <select aria-label="Who drafts first" title={usePeers
                ? `${peers.map(c => c.name).join(', ')} draft independently. ${data.label} reviews. ${repeat ? 'Repeats until you change selection or leave this chat.' : 'This request only.'}`
                : 'Choose who drafts this reply. Auto lets the lead decide. Full team uses all enabled built-in CLI teammates.'}
                className="halo-press max-w-[46%] min-w-0 cursor-pointer rounded-lg px-1 py-1 text-[11px] font-medium"
                style={{background: 'var(--halo-input)', color: first ? 'var(--halo-accent-cyan-text)' : 'var(--halo-text)'}}
                disabled={busy} value={first} onChange={e => setFirst(e.target.value)}>
                <option value="">{team ? (team.members.length === 1 ? `Auto · ${team.members[0].name}` : `Auto · ${team.members.length} teammates`) : 'Auto team'}</option>
                {peers.length >= 2 && <option value={FULL_TEAM}>Full team · {peers.map(c => c.name).join(', ')}</option>}
                {peers.length >= 2 && <option value="@keep-team">Keep team · {peers.map(c => c.name).join(', ')} each turn</option>}
                <option value={LEAD_ONLY}>{data.label} only</option>
                {teammates.map(c => <option key={c.id} value={c.id}>{c.name} first{routedModel(c) ? ' · via Agy' : ''}</option>)}
              </select>
            ) : <span className="text-[11px] font-medium" style={{color:'var(--halo-muted)'}}>{via ? 'Via Agy' : 'Effort'}</span>}
            {via ? (
              <button type="button" title={`Via Antigravity · ${via} · Manage connection`}
                onClick={() => openSettings(true, 'connections')}
                className="min-w-0 truncate rounded-full px-2 py-1 text-[10.5px] font-medium hover:bg-white/10"
                style={{color:'var(--halo-accent-cyan-text)'}}>
                {isLead ? 'Via Agy · ' : ''}{via}
              </button>
            ) : (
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
            )}
          </div>
        </div>
      </div>
    </>
  );
}
