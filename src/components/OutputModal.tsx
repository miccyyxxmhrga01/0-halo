import {
  Check,
  Copy,
  FileDiff,
  FileText,
  GitCommitHorizontal,
  Loader2,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { parseMarkdownBlocks } from '../lib/markdownBlocks';
import { useHaloStore } from '../store/useHaloStore';
import type { OutputNodeData, OutputTab } from '../types/halo';
import { AILogo } from './AILogo';

const TABS: { id: OutputTab; label: string; icon: typeof FileText }[] = [
  { id: 'answer', label: 'Final Answer', icon: FileText },
  { id: 'preview', label: 'Play Preview', icon: Play },
  { id: 'changes', label: 'Changes', icon: FileDiff },
  { id: 'trace', label: 'Handoff Trace', icon: GitCommitHorizontal },
];

export function OutputModal() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const expanded = useHaloStore((s) => s.outputExpanded);
  const tab = useHaloStore((s) => s.outputTab);
  const setOutputExpanded = useHaloStore((s) => s.setOutputExpanded);
  const setOutputTab = useHaloStore((s) => s.setOutputTab);
  const saveCurrentOutputToAion = useHaloStore((s) => s.saveCurrentOutputToAion);
  const savingToAion = useHaloStore((s) => s.savingToAion);
  const workspacePath = useHaloStore((s) => s.workspacePath);
  const workspaceChanges = useHaloStore((s) => s.workspaceChanges);
  const loadingChanges = useHaloStore((s) => s.loadingChanges);
  const refreshWorkspaceChanges = useHaloStore((s) => s.refreshWorkspaceChanges);
  const outputNode = useHaloStore((s) => s.nodes.find((n) => n.id === 'output'));

  useEffect(() => {
    if (expanded && tab === 'changes' && workspacePath) {
      void refreshWorkspaceChanges();
    }
  }, [expanded, tab, workspacePath, refreshWorkspaceChanges]);

  const answerText =
    outputNode && outputNode.type === 'outputCard' ? outputNode.data.answerMarkdown : '';
  const blocks = useMemo(() => parseMarkdownBlocks(answerText), [answerText]);

  if (!expanded || !outputNode || outputNode.type !== 'outputCard') {
    return null;
  }

  const data = outputNode.data as OutputNodeData;
  const saveStatus = data.aionSaveStatus;

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="halo-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-sm"
      style={{ background: 'var(--halo-overlay)' }}
    >
      <div
        className="halo-modal-enter flex h-[min(760px,88vh)] w-[min(1080px,92vw)] flex-col overflow-hidden rounded-2xl shadow-2xl"
        style={{
          background: 'var(--halo-panel-solid)',
          border: '1px solid var(--halo-border-strong)',
        }}
      >
        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--halo-border)' }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: data.hasOutput ? '#10B981' : 'var(--halo-subtle)' }}
            />
            <h2
              className="m-0 text-sm font-semibold"
              style={{ color: 'var(--halo-text-strong)' }}
            >
              Output
            </h2>

            <div
              className="flex items-center gap-1 rounded-lg p-0.5"
              style={{
                background: 'var(--halo-input)',
                border: '1px solid var(--halo-border)',
              }}
            >
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOutputTab(id)}
                  className="halo-press flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium"
                  style={{
                    background: tab === id ? 'var(--halo-surface)' : 'transparent',
                    color: tab === id ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data.hasOutput && data.answerMarkdown.trim() && (
              <button
                type="button"
                onClick={() => void copyText('all', data.answerMarkdown)}
                className="halo-btn-ghost halo-press flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
              >
                {copiedId === 'all' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void saveCurrentOutputToAion()}
              disabled={!data.hasOutput || savingToAion}
              className={`halo-press flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-40 ${
                data.savedToAion
                  ? 'border border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                  : 'halo-cyan-pill'
              }`}
            >
              {savingToAion ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </>
              ) : data.savedToAion ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Saved to Aion
                </>
              ) : (
                <>
                  <AILogo brand="aion" size={14} color="#22D3EE" />
                  Save to Aion
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setOutputExpanded(false)}
              className="halo-btn-ghost halo-press flex h-8 w-8 items-center justify-center rounded-lg"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Real Aion save feedback bar */}
        {saveStatus && (
          <div
            className="flex items-center justify-between px-5 py-2 text-[11px]"
            style={{
              background:
                saveStatus.status === 'created' || saveStatus.status === 'updated'
                  ? 'rgba(16,185,129,0.1)'
                  : 'rgba(245,158,11,0.1)',
              borderBottom: '1px solid var(--halo-border)',
              color:
                saveStatus.status === 'created' || saveStatus.status === 'updated'
                  ? '#10B981'
                  : '#F59E0B',
            }}
          >
            <span className="truncate">
              {saveStatus.path
                ? `Aion (${saveStatus.status}): ${saveStatus.path}`
                : `Aion (${saveStatus.status})${saveStatus.reason ? `: ${saveStatus.reason}` : ''}`}
            </span>
          </div>
        )}

        {/* Body */}
        <div
          key={tab}
          className="halo-tab-fade min-h-0 flex-1 overflow-auto"
          style={{ background: 'var(--halo-bg)' }}
        >
          {tab === 'answer' && (
            <div className="mx-auto max-w-3xl space-y-3 p-7">
              {!data.hasOutput || blocks.length === 0 ? (
                <div className="halo-surface rounded-xl p-8 text-center">
                  <h3
                    className="m-0 text-sm font-semibold"
                    style={{ color: 'var(--halo-text-strong)' }}
                  >
                    No output generated yet
                  </h3>
                  <p
                    className="mt-2 mb-0 text-xs leading-relaxed"
                    style={{ color: 'var(--halo-muted)' }}
                  >
                    Send a prompt from a linked AI window. The real answer will appear here when it
                    finishes.
                  </p>
                </div>
              ) : (
                blocks.map((block, idx) => {
                  if (block.type === 'heading') {
                    return (
                      <h3
                        key={idx}
                        className={`m-0 pt-2 font-semibold ${
                          block.level === 1 ? 'text-xl' : block.level === 2 ? 'text-lg' : 'text-sm'
                        }`}
                        style={{ color: 'var(--halo-text-strong)' }}
                      >
                        {block.text}
                      </h3>
                    );
                  }
                  if (block.type === 'bullet') {
                    return (
                      <p
                        key={idx}
                        className="m-0 pl-4 text-sm leading-6"
                        style={{ color: 'var(--halo-text)' }}
                      >
                        • {block.text}
                      </p>
                    );
                  }
                  if (block.type === 'code') {
                    const blockId = `code-${idx}`;
                    return (
                      <div key={idx} className="halo-surface overflow-hidden rounded-xl">
                        <div
                          className="flex items-center justify-between px-3.5 py-1.5 text-[11px]"
                          style={{
                            borderBottom: '1px solid var(--halo-border)',
                            color: 'var(--halo-muted)',
                          }}
                        >
                          <span className="font-mono">{block.lang}</span>
                          <button
                            type="button"
                            onClick={() => void copyText(blockId, block.code)}
                            className="halo-press flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/8"
                          >
                            {copiedId === blockId ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                        <pre
                          className="m-0 overflow-x-auto p-3.5 font-mono text-xs leading-relaxed"
                          style={{ background: 'var(--halo-input)', color: 'var(--halo-text-strong)' }}
                        >
                          <code>{block.code}</code>
                        </pre>
                      </div>
                    );
                  }
                  return (
                    <p
                      key={idx}
                      className="m-0 text-sm leading-7"
                      style={{ color: 'var(--halo-text)' }}
                    >
                      {block.text}
                    </p>
                  );
                })
              )}
            </div>
          )}

          {tab === 'preview' &&
            (data.previewHtml ? (
              <iframe
                title="0 - Halo Live Output Preview"
                sandbox="allow-scripts"
                srcDoc={data.previewHtml}
                className="h-full w-full border-0 bg-white"
              />
            ) : (
              <div className="mx-auto max-w-2xl p-10">
                <div className="halo-surface rounded-xl p-8 text-center">
                  <Play className="mx-auto mb-3 h-6 w-6 opacity-50" />
                  <h3
                    className="m-0 text-sm font-semibold"
                    style={{ color: 'var(--halo-text-strong)' }}
                  >
                    No playable preview yet
                  </h3>
                  <p
                    className="mt-2 mb-0 text-xs leading-relaxed"
                    style={{ color: 'var(--halo-muted)' }}
                  >
                    Ask any AI to build an HTML page, UI prototype, or SVG. 0 - Halo loads the
                    generated code here automatically.
                  </p>
                </div>
              </div>
            ))}

          {tab === 'changes' && (
            <div className="mx-auto max-w-2xl space-y-3 p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--halo-muted)' }}>
                  {workspacePath ?? 'No project folder selected'}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshWorkspaceChanges()}
                  disabled={!workspacePath || loadingChanges}
                  className="halo-btn-ghost halo-press flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium disabled:opacity-40"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingChanges ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {!workspacePath ? (
                <div className="halo-surface rounded-xl p-8 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                  Open a project folder from the floating canvas bar to inspect file changes.
                </div>
              ) : !workspaceChanges?.isGitRepo ? (
                <div className="halo-surface rounded-xl p-8 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                  This folder is not a Git repository yet.
                </div>
              ) : workspaceChanges.files.length === 0 ? (
                <div className="halo-surface rounded-xl p-8 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                  Working tree is clean. No changed files.
                </div>
              ) : (
                <div className="halo-surface overflow-hidden rounded-xl">
                  {workspaceChanges.files.map((file, idx) => {
                    const color = file.status.includes('D')
                      ? '#EF4444'
                      : file.status.includes('A') || file.status.includes('?')
                        ? '#10B981'
                        : '#F59E0B';
                    return (
                      <div
                        key={`${file.status}-${file.path}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        style={
                          idx < workspaceChanges.files.length - 1
                            ? { borderBottom: '1px solid var(--halo-border)' }
                            : undefined
                        }
                      >
                        <span className="truncate font-mono" style={{ color: 'var(--halo-text)' }}>
                          {file.path}
                        </span>
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                          style={{
                            color,
                            background: `${color}1A`,
                          }}
                        >
                          {file.status || 'M'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'trace' && (
            <div className="mx-auto max-w-2xl space-y-2.5 p-6">
              {data.trace.length === 0 ? (
                <div className="halo-surface rounded-xl p-8 text-center">
                  <p className="m-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
                    No handoff steps recorded yet.
                  </p>
                </div>
              ) : (
                data.trace.map((entry) => (
                  <div
                    key={entry.id}
                    className="halo-surface flex items-start justify-between rounded-xl px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div
                        className="flex items-center gap-2 text-xs font-semibold"
                        style={{ color: 'var(--halo-text-strong)' }}
                      >
                        {entry.fromBrand && <AILogo brand={entry.fromBrand} size={13} />}
                        <span>{entry.from}</span>
                        <span style={{ color: 'var(--halo-muted)' }}>→</span>
                        {entry.toBrand && <AILogo brand={entry.toBrand} size={13} />}
                        <span>{entry.to}</span>
                      </div>
                      <p
                        className="mt-1 mb-0 break-words text-xs"
                        style={{ color: 'var(--halo-muted)' }}
                      >
                        {entry.summary}
                      </p>
                    </div>
                    <span
                      className="ml-3 shrink-0 font-mono text-[11px]"
                      style={{ color: 'var(--halo-subtle)' }}
                    >
                      {entry.timestamp}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
