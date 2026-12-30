import { ProjectPanel } from './components/ProjectPanel';
import { useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { HomeWelcome } from './components/HomeWelcome';
import { CanvasWorkspace } from './components/canvas/CanvasWorkspace';
import { OutputModal } from './components/OutputModal';
import { SettingsModal } from './components/SettingsModal';
import { AddAIModal } from './components/AddAIModal';
import { subscribeAiStream, subscribeBrowserUrl } from './lib/tauriBridge';
import { useHaloStore } from './store/useHaloStore';

export default function App() {
  const hydrateConversations = useHaloStore((s) => s.hydrateConversations);
  const refreshProviders = useHaloStore((s) => s.refreshProviders);
  const refreshExtensions = useHaloStore((s) => s.refreshExtensions);
  const refreshAccountsUsage = useHaloStore((s) => s.refreshAccountsUsage);
  const handleStreamEvent = useHaloStore((s) => s.handleStreamEvent);
  const syncSystemTheme = useHaloStore((s) => s.syncSystemTheme);
  const setBrowserUrl = useHaloStore((s) => s.setBrowserUrl);
  const reducedMotion = useHaloStore((s) => s.generalPrefs.reducedMotion);
  const activeConversation = useHaloStore((s) =>
    s.conversations.find((c) => c.id === s.activeConversationId)
  );
  const hasStarted = activeConversation?.hasStarted ?? false;

  const toggleSidebar = useHaloStore((s) => s.toggleSidebar);
  const newConversation = useHaloStore((s) => s.newConversation);
  const settingsOpen = useHaloStore((s) => s.settingsOpen);
  const setSettingsOpen = useHaloStore((s) => s.setSettingsOpen);
  const outputExpanded = useHaloStore((s) => s.outputExpanded);
  const outputTab = useHaloStore((s) => s.outputTab);
  const setOutputExpanded = useHaloStore((s) => s.setOutputExpanded);
  const openOutputBrowser = useHaloStore((s) => s.openOutputBrowser);

  useEffect(() => {
    void hydrateConversations();
    void refreshProviders();
    void refreshExtensions();
    void refreshAccountsUsage();

    let cancelled = false;
    let unlistenStream: (() => void) | undefined;
    let unlistenBrowserUrl: (() => void) | undefined;

    void subscribeAiStream(handleStreamEvent).then((fn) => {
      if (cancelled) fn();
      else unlistenStream = fn;
    });

    void subscribeBrowserUrl((url) => setBrowserUrl(url)).then((fn) => {
      if (cancelled) fn();
      else unlistenBrowserUrl = fn;
    });

    let focusTimer: number | undefined;
    const onFocus = () => {
      if (focusTimer !== undefined) {
        window.clearTimeout(focusTimer);
      }
      focusTimer = window.setTimeout(() => {
        void refreshAccountsUsage();
      }, 1500);
    };
    window.addEventListener('focus', onFocus);

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onThemeChange = () => syncSystemTheme();
    media?.addEventListener('change', onThemeChange);

    return () => {
      cancelled = true;
      if (unlistenStream) unlistenStream();
      if (unlistenBrowserUrl) unlistenBrowserUrl();
      if (focusTimer !== undefined) window.clearTimeout(focusTimer);
      window.removeEventListener('focus', onFocus);
      media?.removeEventListener('change', onThemeChange);
    };
  }, [
    hydrateConversations,
    refreshProviders,
    refreshExtensions,
    refreshAccountsUsage,
    handleStreamEvent,
    syncSystemTheme,
    setBrowserUrl,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (e.shiftKey && key === 'b') {
        e.preventDefault();
        if (outputExpanded && outputTab === 'browser') {
          setOutputExpanded(false);
        } else {
          openOutputBrowser();
        }
      } else if (key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (key === ',') {
        e.preventDefault();
        setSettingsOpen(!settingsOpen, 'general');
      } else if (key === 'n') {
        e.preventDefault();
        newConversation();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    toggleSidebar,
    newConversation,
    settingsOpen,
    setSettingsOpen,
    outputExpanded,
    outputTab,
    setOutputExpanded,
    openOutputBrowser,
  ]);

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden ${
        reducedMotion ? 'halo-reduced-motion' : ''
      }`}
      style={{ background: 'var(--halo-bg)', color: 'var(--halo-text)' }}
    >
      {/* Fully unmount canvas under Home so card text and glows never bleed through */}
      {hasStarted ? <CanvasWorkspace showHud /> : <HomeWelcome />}

      {/* Floating Codex-style sidebar */}
      <Sidebar />

      <OutputModal />
      <SettingsModal />
      <AddAIModal />
      <ProjectPanel />
    </div>
  );
}
