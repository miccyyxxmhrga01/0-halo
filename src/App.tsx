import { useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { HomeWelcome } from './components/HomeWelcome';
import { CanvasWorkspace } from './components/canvas/CanvasWorkspace';
import { OutputModal } from './components/OutputModal';
import { SettingsModal } from './components/SettingsModal';
import { AddAIModal } from './components/AddAIModal';
import { subscribeAiStream } from './lib/tauriBridge';
import { useHaloStore } from './store/useHaloStore';

export default function App() {
  const hydrateConversations = useHaloStore((s) => s.hydrateConversations);
  const refreshProviders = useHaloStore((s) => s.refreshProviders);
  const refreshExtensions = useHaloStore((s) => s.refreshExtensions);
  const handleStreamEvent = useHaloStore((s) => s.handleStreamEvent);
  const syncSystemTheme = useHaloStore((s) => s.syncSystemTheme);
  const reducedMotion = useHaloStore((s) => s.generalPrefs.reducedMotion);
  const activeConversation = useHaloStore((s) =>
    s.conversations.find((c) => c.id === s.activeConversationId)
  );
  const hasStarted = activeConversation?.hasStarted ?? false;

  const toggleSidebar = useHaloStore((s) => s.toggleSidebar);
  const newConversation = useHaloStore((s) => s.newConversation);
  const settingsOpen = useHaloStore((s) => s.settingsOpen);
  const setSettingsOpen = useHaloStore((s) => s.setSettingsOpen);

  useEffect(() => {
    void hydrateConversations();
    void refreshProviders();
    void refreshExtensions();

    let unlisten: (() => void) | undefined;
    void subscribeAiStream(handleStreamEvent).then((fn) => {
      unlisten = fn;
    });

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onThemeChange = () => syncSystemTheme();
    media?.addEventListener('change', onThemeChange);

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'b') {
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
      if (unlisten) unlisten();
      media?.removeEventListener('change', onThemeChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    hydrateConversations,
    refreshProviders,
    refreshExtensions,
    handleStreamEvent,
    syncSystemTheme,
    toggleSidebar,
    newConversation,
    settingsOpen,
    setSettingsOpen,
  ]);

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden ${
        reducedMotion ? 'halo-reduced-motion' : ''
      }`}
      style={{ background: 'var(--halo-bg)', color: 'var(--halo-text)' }}
    >
      {/* Full-bleed Figma canvas is always the base surface */}
      <CanvasWorkspace showHud={hasStarted} />

      {/* Welcome orb floats over the live canvas before a chat begins */}
      {!hasStarted && <HomeWelcome />}

      {/* Floating Codex-style sidebar */}
      <Sidebar />

      <OutputModal />
      <SettingsModal />
      <AddAIModal />
    </div>
  );
}
