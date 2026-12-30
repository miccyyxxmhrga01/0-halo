import { InlineText } from './CompactMarkdown';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileDiff,
  FileText,
  GitCommitHorizontal,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  RotateCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseMarkdownBlocks } from '../lib/markdownBlocks';
import { extractUrls } from '../lib/orchestratorUtils';
import {
  browserAction,
  browserNavigate,
  browserSync,
  isTauriRuntime,
  openExternalTarget,
} from '../lib/tauriBridge';
import { useHaloStore } from '../store/useHaloStore';
import type { OutputNodeData, OutputTab } from '../types/halo';
import { AILogo } from './AILogo';
import { MediaImage } from './MediaImage';

const TABS: { id: OutputTab; label: string; icon: typeof FileText }[] = [
  { id: 'answer', label: 'Final Answer', icon: FileText },
  { id: 'preview', label: 'Play Preview', icon: Play },
  { id: 'browser', label: 'Browser', icon: Globe },
  { id: 'changes', label: 'Changes', icon: FileDiff },
  { id: 'trace', label: 'Handoff Trace', icon: GitCommitHorizontal },
];

const QUICK_SITES = [
  { label: 'ChatGPT', url: 'https://chatgpt.com' },
  { label: 'Claude', url: 'https://claude.ai' },
  { label: 'Gemini', url: 'https://gemini.google.com' },
  { label: 'Localhost', url: 'http://localhost:5173' },
  { label: 'Google', url: 'https://www.google.com' },
];

const EMPTY_OUTPUT_DATA: OutputNodeData = {
  title: 'Output',
  hasOutput: false,
  summary: '',
  answerMarkdown: '',
  previewHtml: '',
  trace: [],
  savedToAion: false,
  aionSaveStatus: null,
};

function normalizeBrowserUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'https://www.google.com';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (!/\s/.test(trimmed) && trimmed.includes('.')) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function normalizeUrlKey(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

function shortUrlLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const raw = `${parsed.host}${path}`;
    return raw.length > 30 ? `${raw.slice(0, 29)}…` : raw;
  } catch {
    return url.length > 30 ? `${url.slice(0, 29)}…` : url;
  }
}

export function OutputModal() {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const expanded = useHaloStore((s) => s.outputExpanded);
  const outputFullscreen = useHaloStore((s) => s.outputFullscreen);
  const tab = useHaloStore((s) => s.outputTab);
  const browserUrl = useHaloStore((s) => s.browserUrl);
  const settingsOpen = useHaloStore((s) => s.settingsOpen);
  const addAiOpen = useHaloStore((s) => s.addAiOpen);
  const projectOpen = useHaloStore((s) => s.projectOpen);
  const setOutputExpanded = useHaloStore((s) => s.setOutputExpanded);
  const setOutputFullscreen = useHaloStore((s) => s.setOutputFullscreen);
  const setOutputTab = useHaloStore((s) => s.setOutputTab);
  const setBrowserUrl = useHaloStore((s) => s.setBrowserUrl);
  const openOutputBrowser = useHaloStore((s) => s.openOutputBrowser);
  const saveCurrentOutputToAion = useHaloStore((s) => s.saveCurrentOutputToAion);
  const savingToAion = useHaloStore((s) => s.savingToAion);
  const workspacePath = useHaloStore((s) => s.workspacePath);
  const workspaceChanges = useHaloStore(s => s.scannedWorkspace === s.workspacePath ? s.workspaceChanges : null);
  const loadingChanges = useHaloStore((s) => s.loadingChanges);
  const refreshWorkspaceChanges = useHaloStore((s) => s.refreshWorkspaceChanges);
  const outputNode = useHaloStore((s) => s.nodes.find((n) => n.id === 'output'));

  const [urlDraft, setUrlDraft] = useState(browserUrl);
  const browserViewportRef = useRef<HTMLDivElement>(null);
  const browserUrlRef = useRef(browserUrl);
  const lastSentUrlRef = useRef<string | null>(null);

  const tauri = isTauriRuntime();
  const shouldShowNativeBrowser =
    tauri && expanded && tab === 'browser' && !settingsOpen && !addAiOpen && !projectOpen;

  useEffect(() => {
    browserUrlRef.current = browserUrl;
    setUrlDraft(browserUrl);
  }, [browserUrl]);

  useEffect(() => {
    if (expanded && tab === 'changes' && workspacePath) {
      void refreshWorkspaceChanges();
    }
  }, [expanded, tab, workspacePath, refreshWorkspaceChanges]);

  useEffect(() => {
    if (!expanded || settingsOpen || addAiOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (outputFullscreen) {
          setOutputFullscreen(false);
        } else {
          setOutputExpanded(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    expanded,
    outputFullscreen,
    settingsOpen,
    addAiOpen,
    setOutputFullscreen,
    setOutputExpanded,
  ]);

  const syncNativeBrowser = useCallback((sendUrlIfChanged: boolean) => {
    const el = browserViewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const currentUrl = browserUrlRef.current;
    const shouldSendUrl = sendUrlIfChanged && currentUrl !== lastSentUrlRef.current;
    if (shouldSendUrl) {
      lastSentUrlRef.current = currentUrl;
    }

    void browserSync({
      url: shouldSendUrl ? currentUrl : null,
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      visible: true,
    });
  }, []);

  // Show/hide native WebView2 and bind debounced resize listeners
  useEffect(() => {
    if (!shouldShowNativeBrowser) return;

    const rafId = window.requestAnimationFrame(() => {
      syncNativeBrowser(true);
    });
    const timerId = window.setTimeout(() => {
      syncNativeBrowser(false);
    }, 180);

    let resizeTimer: number | undefined;
    const scheduleResizeSync = () => {
      if (resizeTimer !== undefined) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        syncNativeBrowser(false);
      }, 40);
    };

    window.addEventListener('resize', scheduleResizeSync);

    const el = browserViewportRef.current;
    let observer: ResizeObserver | undefined;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(scheduleResizeSync);
      observer.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (resizeTimer !== undefined) {
        window.clearTimeout(resizeTimer);
      }
      window.removeEventListener('resize', scheduleResizeSync);
      observer?.disconnect();
      void browserAction('hide');
    };
  }, [shouldShowNativeBrowser, syncNativeBrowser]);

  // Re-sync bounds when toggling fullscreen without hiding the WebView
  useEffect(() => {
    if (!shouldShowNativeBrowser) return;
    syncNativeBrowser(false);
    const rafId = window.requestAnimationFrame(() => {
      syncNativeBrowser(false);
    });
    const timerId = window.setTimeout(() => {
      syncNativeBrowser(false);
    }, 180);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [shouldShowNativeBrowser, outputFullscreen, syncNativeBrowser]);

  // Navigate when browserUrl changes while native browser is visible
  useEffect(() => {
    if (!shouldShowNativeBrowser) return;
    if (browserUrl !== lastSentUrlRef.current) {
      syncNativeBrowser(true);
    }
  }, [shouldShowNativeBrowser, browserUrl, syncNativeBrowser]);

  const answerText =
    outputNode && outputNode.type === 'outputCard' ? outputNode.data.answerMarkdown : '';
  const blocks = useMemo(() => parseMarkdownBlocks(answerText, true), [answerText]);
  const answerUrls = useMemo(() => extractUrls(answerText).slice(0, 6), [answerText]);
  const extraQuickUrls = useMemo(() => {
    const builtInKeys = new Set(QUICK_SITES.map((s) => normalizeUrlKey(s.url)));
    return answerUrls
      .filter((u) => !builtInKeys.has(normalizeUrlKey(u)))
      .slice(0, 3);
  }, [answerUrls]);

  if (!expanded) {
    return null;
  }

  const data: OutputNodeData =
    outputNode && outputNode.type === 'outputCard'
      ? (outputNode.data as OutputNodeData)
      : EMPTY_OUTPUT_DATA;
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

  const navigateTo = (raw: string) => {
    const normalized = normalizeBrowserUrl(raw);
    setUrlDraft(normalized);
    browserUrlRef.current = normalized;
    lastSentUrlRef.current = normalized;
    setBrowserUrl(normalized);
    if (tauri) {
      void browserNavigate(normalized);
    }
  };

  const isBrowserTab = tab === 'browser';

  return (
    <div
      className={`halo-backdrop-enter fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm ${
        outputFullscreen ? 'p-0' : 'p-6'
      }`}
      style={{ background: 'var(--halo-overlay)' }}
    >
      <div
        className={`${isBrowserTab ? '' : 'halo-modal-enter '}flex flex-col overflow-hidden shadow-2xl ${
          outputFullscreen
            ? 'h-screen w-screen rounded-none border-0'
            : 'h-[min(760px,88vh)] w-[min(1080px,92vw)] rounded-2xl'
        }`}
        style={{
          background: 'var(--halo-panel-solid)',
          border: outputFullscreen ? 'none' : '1px solid var(--halo-border-strong)',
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
              onClick={() => setOutputFullscreen(!outputFullscreen)}
              className="halo-btn-ghost halo-press flex h-8 w-8 items-center justify-center rounded-lg"
              title={outputFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
              aria-label={outputFullscreen ? 'Exit Full Screen' : 'Full Screen'}
            >
              {outputFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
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
          className={`${isBrowserTab ? 'flex flex-col overflow-hidden' : 'halo-tab-fade overflow-auto'} min-h-0 flex-1`}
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
                        <InlineText text={block.text} />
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
                        • <InlineText text={block.text} />
                      </p>
                    );
                  }
                  if (block.type === 'image') {
                    return (
                      <div key={idx} className="py-1">
                        <MediaImage src={block.src} alt={block.alt} />
                      </div>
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
                      <InlineText text={block.text} />
                    </p>
                  );
                })
              )}

              {answerUrls.length > 0 && (
                <div
                  className="halo-surface mt-5 rounded-xl px-4 py-3"
                  style={{ border: '1px solid var(--halo-border)' }}
                >
                  <div
                    className="mb-2 text-[11px] font-semibold"
                    style={{ color: 'var(--halo-muted)' }}
                  >
                    Links found
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {answerUrls.map((url) => (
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
                          className="halo-press flex min-w-0 items-center gap-1.5 py-1 pl-2.5 pr-2 text-[11.5px] font-medium hover:bg-white/8"
                          style={{ color: 'var(--halo-accent-cyan-text)' }}
                        >
                          <Globe className="h-3 w-3 shrink-0" />
                          <span className="truncate">{shortUrlLabel(url)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openExternalTarget(url)}
                          title="Go to Browser"
                          aria-label={`Open ${url} in system browser`}
                          className="halo-press flex items-center justify-center py-1 pl-1.5 pr-2 hover:bg-white/8"
                          style={{
                            borderLeft: '1px solid var(--halo-border)',
                            color: 'var(--halo-muted)',
                          }}
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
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

          {tab === 'browser' && (
            <div className="flex min-h-0 flex-1 flex-col">
              {/* Browser control bar */}
              <div
                className="shrink-0 space-y-2 px-4 py-2.5"
                style={{
                  background: 'var(--halo-panel-solid)',
                  borderBottom: '1px solid var(--halo-border)',
                }}
              >
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void browserAction('back')}
                      title="Back"
                      aria-label="Back"
                      className="halo-btn-ghost halo-press flex h-8 w-8 items-center justify-center rounded-lg"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void browserAction('forward')}
                      title="Forward"
                      aria-label="Forward"
                      className="halo-btn-ghost halo-press flex h-8 w-8 items-center justify-center rounded-lg"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void browserAction('reload')}
                      title="Reload"
                      aria-label="Reload"
                      className="halo-btn-ghost halo-press flex h-8 w-8 items-center justify-center rounded-lg"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      navigateTo(urlDraft);
                    }}
                    className="flex min-w-0 flex-1"
                  >
                    <input
                      type="text"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="Enter URL, localhost:5173, or search..."
                      className="halo-input h-8 w-full rounded-lg px-3 text-xs"
                    />
                  </form>

                  <button
                    type="button"
                    onClick={() => setOutputFullscreen(!outputFullscreen)}
                    title={outputFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
                    aria-label={outputFullscreen ? 'Exit Full Screen' : 'Full Screen'}
                    className="halo-btn-ghost halo-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  >
                    {outputFullscreen ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void openExternalTarget(browserUrl)}
                    title="Open current URL in your regular browser"
                    className="halo-cyan-pill halo-press flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Go to Browser
                  </button>
                </div>

                {/* Quick site pills + detected Answer URLs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_SITES.map((site) => {
                    const active = normalizeUrlKey(browserUrl) === normalizeUrlKey(site.url);
                    return (
                      <button
                        key={site.url}
                        type="button"
                        onClick={() => navigateTo(site.url)}
                        className="halo-press rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        style={{
                          background: active ? 'var(--halo-surface)' : 'var(--halo-chip-bg)',
                          border: active
                            ? '1px solid var(--halo-border-strong)'
                            : '1px solid var(--halo-border)',
                          color: active ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                        }}
                      >
                        {site.label}
                      </button>
                    );
                  })}

                  {extraQuickUrls.map((url) => {
                    const active = normalizeUrlKey(browserUrl) === normalizeUrlKey(url);
                    return (
                      <button
                        key={url}
                        type="button"
                        onClick={() => navigateTo(url)}
                        title={url}
                        className="halo-press flex max-w-[180px] items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        style={{
                          background: active ? 'var(--halo-surface)' : 'var(--halo-chip-bg)',
                          border: active
                            ? '1px solid var(--halo-border-strong)'
                            : '1px solid var(--halo-border)',
                          color: active ? 'var(--halo-text-strong)' : 'var(--halo-accent-cyan-text)',
                        }}
                      >
                        <Globe className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{shortUrlLabel(url)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Native WebView2 mount slot or web preview fallback */}
              {tauri ? (
                <div
                  ref={browserViewportRef}
                  className="relative min-h-0 flex-1 w-full bg-white"
                />
              ) : (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div
                    className="flex shrink-0 items-center justify-between gap-2 px-4 py-1.5 text-[11px]"
                    style={{
                      background: 'var(--halo-input)',
                      borderBottom: '1px solid var(--halo-border)',
                      color: 'var(--halo-muted)',
                    }}
                  >
                    <span>Built-in logins work in the 0 - Halo desktop app.</span>
                    <button
                      type="button"
                      onClick={() => void openExternalTarget(browserUrl)}
                      className="halo-btn-ghost halo-press inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Go to Browser
                    </button>
                  </div>
                  <iframe
                    title="0 - Halo Output Browser"
                    src={browserUrl}
                    className="min-h-0 flex-1 w-full border-0 bg-white"
                  />
                </div>
              )}
            </div>
          )}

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
              ) : loadingChanges || !workspaceChanges ? (
                <div role="status" className="p-6 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                  Checking project files…
                </div>
              ) : !workspaceChanges.isGitRepo ? (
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
                        <span title={file.path} className="min-w-0 break-all font-mono" style={{ color: 'var(--halo-text)' }}>
                          {file.path}
                        </span>
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                          style={{
                            color,
                            background: `${color}1A`,
                          }}
                        >
                          {file.status === '??' ? 'New' : file.status || 'M'}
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
                        <InlineText text={entry.summary} summary />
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
