import {
  ArrowLeft,
  Blocks,
  Briefcase,
  FolderOpen,
  Globe,
  Monitor,
  Moon,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Server,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { listAgyModels, pickWorkspaceFolder } from '../lib/tauriBridge';
import { ALL_STRENGTHS, EFFORT_ORDER, useHaloStore } from '../store/useHaloStore';
import type {
  AccountUsageInfo,
  BrandIcon,
  CanvasGridStyle,
  EffortLevel,
  ReplyStyle,
  SettingsSectionId,
  ThemePreference,
} from '../types/halo';
import { AILogo } from './AILogo';
import { HaloOrb } from './HaloOrb';

const API_FIELDS: { key: 'openai' | 'anthropic' | 'gemini_api'; label: string; placeholder: string }[] = [
  { key: 'openai', label: 'OpenAI / ChatGPT API Key', placeholder: 'sk-...' },
  { key: 'anthropic', label: 'Anthropic / Claude API Key', placeholder: 'sk-ant-...' },
  { key: 'gemini_api', label: 'Gemini API Key', placeholder: 'AIza...' },
];

const ACCOUNT_BRAND: Record<string, { brand: BrandIcon; color: string }> = {
  agy: { brand: 'agy', color: '#A78BFA' },
  claude: { brand: 'claude', color: '#D97757' },
  codex: { brand: 'codex', color: '#10A37F' },
  gemini: { brand: 'gemini', color: '#4E8CFF' },
};

function formatAccountSubtitle(acct: AccountUsageInfo): string {
  const parts: string[] = [];
  const percentMeters = acct.meters.filter((m) => m.remainingPercent !== null);
  if (percentMeters.length > 0) {
    parts.push(
      percentMeters
        .map((m) => `${m.label}: ${Math.round(m.remainingPercent as number)}%`)
        .join(' · ')
    );
  }
  if (acct.accountHint) {
    parts.push(acct.accountHint);
  } else if (percentMeters.length === 0 && acct.statusNote) {
    parts.push(acct.statusNote);
  }
  parts.push(`${acct.runsToday} today / ${acct.runsWeek} wk`);
  return parts.join(' · ');
}

const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low',
  medium: 'Med',
  high: 'High',
  max: 'Max',
};

interface NavGroup {
  heading: string;
  items: {
    id: SettingsSectionId;
    label: string;
    icon: typeof Settings;
    keywords: string;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'PREFERENCES',
    items: [
      { id: 'general', label: 'General', icon: Settings, keywords: 'workspace wire shortcut enter coding focus' },
      { id: 'appearance', label: 'Appearance', icon: Sun, keywords: 'dark light system theme grid minimap motion' },
      { id: 'preferences', label: 'Preferences', icon: Sliders, keywords: 'reply style concise aion memory' },
    ],
  },
  {
    heading: 'AI TEAM',
    items: [
      { id: 'models', label: 'Models & Effort', icon: Sparkles, keywords: 'lead model effort low medium high max strengths roles claude codex gemini agy chatgpt' },
    ],
  },
  {
    heading: 'EXTENSIONS',
    items: [
      { id: 'plugins', label: 'Plugins', icon: Puzzle, keywords: 'plugins extensions addons' },
      { id: 'mcp', label: 'MCP Servers', icon: Server, keywords: 'mcp servers tools stdio http aion' },
      { id: 'skills', label: 'Skills', icon: Blocks, keywords: 'skills prompts instructions' },
    ],
  },
  {
    heading: 'CONNECTIONS',
    items: [
      { id: 'connections', label: 'Providers & Apps', icon: Globe, keywords: 'cli api keys openai anthropic gemini ollama app' },
    ],
  },
];

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors"
      style={{
        background: checked ? '#3B82F6' : 'var(--halo-chip-active-bg)',
        border: checked ? '1px solid rgba(59,130,246,0.5)' : '1px solid var(--halo-border-strong)',
      }}
    >
      <span
        className="inline-block h-4 w-4 rounded-full bg-white shadow"
        style={{
          transform: checked ? 'translateX(23px)' : 'translateX(3px)',
          transition: 'transform 220ms var(--ease-spring)',
        }}
      />
    </button>
  );
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 px-4 py-3.5"
      style={{ borderBottom: '1px solid var(--halo-border)' }}
    >
      <div className="min-w-0">
        <div
          className="text-[13px] font-medium"
          style={{ color: 'var(--halo-text-strong)' }}
        >
          {title}
        </div>
        {description && (
          <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
            {description}
          </p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function ThemePreviewCard({
  mode,
  label,
  subtitle,
  selected,
  onSelect,
}: {
  mode: ThemePreference;
  label: string;
  subtitle: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const Icon = mode === 'system' ? Monitor : mode === 'dark' ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={onSelect}
      className="halo-press halo-card-lift flex flex-col rounded-xl p-3 text-left"
      style={{
        background: 'var(--halo-surface)',
        border: selected ? '1.5px solid #3B82F6' : '1px solid var(--halo-border)',
        boxShadow: selected ? '0 0 0 1px rgba(59,130,246,0.22)' : 'none',
      }}
    >
      {/* Miniature theme preview */}
      <div className="relative mb-3 h-16 w-full overflow-hidden rounded-lg border border-black/10">
        {mode === 'system' ? (
          <div className="flex h-full w-full">
            <div className="flex h-full w-1/2 flex-col gap-1.5 bg-[#0B0D12] p-2">
              <div className="h-2 w-8 rounded bg-white/25" />
              <div className="h-7 w-full rounded border border-white/10 bg-[#151A26]" />
            </div>
            <div className="flex h-full w-1/2 flex-col gap-1.5 bg-[#F4F6FA] p-2">
              <div className="h-2 w-8 rounded bg-slate-900/20" />
              <div className="h-7 w-full rounded border border-slate-900/10 bg-white" />
            </div>
          </div>
        ) : mode === 'dark' ? (
          <div className="flex h-full w-full flex-col gap-1.5 bg-[#0B0D12] p-2">
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-full bg-[#D97757]" />
              <div className="h-2 w-12 rounded bg-white/20" />
            </div>
            <div className="grid flex-1 grid-cols-2 gap-1.5">
              <div className="rounded border border-white/10 bg-[#151A26]" />
              <div className="rounded border border-white/10 bg-[#151A26]" />
            </div>
          </div>
        ) : (
          <div className="flex h-full w-full flex-col gap-1.5 bg-[#F4F6FA] p-2">
            <div className="flex items-center gap-1.5">
              <div className="h-2 w-2 rounded-full bg-[#4E8CFF]" />
              <div className="h-2 w-12 rounded bg-slate-900/18" />
            </div>
            <div className="grid flex-1 grid-cols-2 gap-1.5">
              <div className="rounded border border-slate-900/10 bg-white" />
              <div className="rounded border border-slate-900/10 bg-white" />
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" style={{ color: selected ? '#3B82F6' : 'var(--halo-muted)' }} />
        <span className="text-xs font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
          {label}
        </span>
      </div>
      <span className="mt-0.5 text-[11px]" style={{ color: 'var(--halo-muted)' }}>
        {subtitle}
      </span>
    </button>
  );
}

export function SettingsModal() {
  const open = useHaloStore((s) => s.settingsOpen);
  const section = useHaloStore((s) => s.settingsSection);
  const setSettingsOpen = useHaloStore((s) => s.setSettingsOpen);

  const themePreference = useHaloStore((s) => s.themePreference);
  const setThemePreference = useHaloStore((s) => s.setThemePreference);
  const generalPrefs = useHaloStore((s) => s.generalPrefs);
  const updateGeneralPrefs = useHaloStore((s) => s.updateGeneralPrefs);

  const wireMode = useHaloStore((s) => s.wireMode);
  const setWireMode = useHaloStore((s) => s.setWireMode);
  const workspacePath = useHaloStore((s) => s.workspacePath);
  const setWorkspacePath = useHaloStore((s) => s.setWorkspacePath);

  const leadAi = useHaloStore((s) => s.leadAi);
  const setLeadAi = useHaloStore((s) => s.setLeadAi);
  const roleConfigs = useHaloStore((s) => s.roleConfigs);
  const setProviderEffort = useHaloStore((s) => s.setProviderEffort);
  const setProviderModel = useHaloStore((s) => s.setProviderModel);
  const toggleStrength = useHaloStore((s) => s.toggleStrength);
  const setCustomInstructions = useHaloStore((s) => s.setCustomInstructions);
  const removeCustomAI = useHaloStore((s) => s.removeCustomAI);

  const providerStatuses = useHaloStore((s) => s.providerStatuses);
  const scanningProviders = useHaloStore((s) => s.scanningProviders);
  const refreshProviders = useHaloStore((s) => s.refreshProviders);
  const accountsUsage = useHaloStore((s) => s.accountsUsage);
  const loadingAccounts = useHaloStore((s) => s.loadingAccounts);
  const refreshAccountsUsage = useHaloStore((s) => s.refreshAccountsUsage);
  const launchProviderLogin = useHaloStore((s) => s.launchProviderLogin);

  const plugins = useHaloStore((s) => s.plugins);
  const mcpServers = useHaloStore((s) => s.mcpServers);
  const skills = useHaloStore((s) => s.skills);
  const scanningExtensions = useHaloStore((s) => s.scanningExtensions);
  const refreshExtensions = useHaloStore((s) => s.refreshExtensions);
  const togglePlugin = useHaloStore((s) => s.togglePlugin);
  const addCustomPlugin = useHaloStore((s) => s.addCustomPlugin);
  const removeCustomPlugin = useHaloStore((s) => s.removeCustomPlugin);
  const toggleMcpServer = useHaloStore((s) => s.toggleMcpServer);
  const addCustomMcp = useHaloStore((s) => s.addCustomMcp);
  const removeCustomMcp = useHaloStore((s) => s.removeCustomMcp);
  const toggleSkill = useHaloStore((s) => s.toggleSkill);
  const addCustomSkill = useHaloStore((s) => s.addCustomSkill);
  const removeCustomSkill = useHaloStore((s) => s.removeCustomSkill);

  const apiKeys = useHaloStore((s) => s.apiKeys);
  const setApiKey = useHaloStore((s) => s.setApiKey);
  const aionEnabled = useHaloStore((s) => s.aionEnabled);
  const setAionEnabled = useHaloStore((s) => s.setAionEnabled);
  const setAddAiOpen = useHaloStore((s) => s.setAddAiOpen);

  const [search, setSearch] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [addingPlugin, setAddingPlugin] = useState(false);
  const [pluginDraft, setPluginDraft] = useState({ name: '', description: '', path: '' });
  const [addingMcp, setAddingMcp] = useState(false);
  const [mcpDraft, setMcpDraft] = useState<{ name: string; command: string; transport: 'stdio' | 'http' }>({
    name: '',
    command: '',
    transport: 'stdio',
  });
  const [addingSkill, setAddingSkill] = useState(false);
  const [skillDraft, setSkillDraft] = useState({ name: '', description: '', instructions: '' });
  const [loginMessage, setLoginMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [launchingAccountId, setLaunchingAccountId] = useState<string | null>(null);

  useEffect(() => {
    if (open && section === 'connections' && accountsUsage.length === 0 && !loadingAccounts) {
      void refreshAccountsUsage();
    }
  }, [open, section, accountsUsage.length, loadingAccounts, refreshAccountsUsage]);

  useEffect(() => {
    if (!loginMessage || loginMessage.isError) return;
    const onFocus = () => {
      void refreshAccountsUsage();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loginMessage, refreshAccountsUsage]);

  const handleAccountLogin = async (providerId: string, name: string) => {
    setLaunchingAccountId(providerId);
    setLoginMessage(null);
    try {
      const msg = await launchProviderLogin(providerId);
      setLoginMessage({
        text: msg?.trim()
          ? msg
          : `Opened sign-in for ${name}. Finish signing in, then click Refresh or return to 0 - Halo.`,
        isError: false,
      });
    } catch (err) {
      setLoginMessage({
        text: err instanceof Error ? err.message : `Could not start sign-in for ${name}.`,
        isError: true,
      });
    } finally {
      setLaunchingAccountId(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setSettingsOpen]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [search]);

  if (!open) return null;

  const aiList = Object.values(roleConfigs);
  const aionStatus = providerStatuses.find((p) => p.id === 'aion');
  const filteredSkills = skills.filter((sk) => {
    const q = skillFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      sk.name.toLowerCase().includes(q) ||
      sk.description.toLowerCase().includes(q) ||
      sk.source.toLowerCase().includes(q)
    );
  });

  const badgeFor = (id: SettingsSectionId): number | null => {
    if (id === 'plugins') return plugins.length;
    if (id === 'mcp') return mcpServers.length;
    if (id === 'skills') return skills.length;
    return null;
  };

  return (
    <div
      className="halo-backdrop-enter fixed inset-0 z-50 flex h-screen w-screen overflow-hidden"
      style={{ background: 'var(--halo-bg)', color: 'var(--halo-text)' }}
    >
      {/* Left Settings Sidebar */}
      <aside
        className="halo-modal-enter flex h-full w-64 shrink-0 flex-col px-3 py-3"
        style={{
          background: 'var(--halo-panel-solid)',
          borderRight: '1px solid var(--halo-border)',
        }}
      >
        <button
          type="button"
          onClick={() => setSettingsOpen(false)}
          className="mb-3 flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition hover:bg-white/5"
          style={{ color: 'var(--halo-text-strong)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to canvas
        </button>

        {/* Search settings */}
        <div className="halo-input mb-4 flex items-center gap-2 rounded-xl px-2.5 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search settings"
            className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
            style={{ color: 'var(--halo-text-strong)' }}
          />
        </div>

        {/* Nav Groups */}
        <nav className="flex-1 space-y-5 overflow-y-auto pr-0.5">
          {filteredGroups.map((group) => (
            <div key={group.heading}>
              <div
                className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--halo-subtle)' }}
              >
                {group.heading}
              </div>
              <div className="space-y-0.5">
                {group.items.map(({ id, label, icon: Icon }) => {
                  const active = section === id;
                  const count = badgeFor(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSettingsOpen(true, id)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition"
                      style={{
                        background: active ? 'var(--halo-chip-active-bg)' : 'transparent',
                        color: active ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                      }}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 opacity-80" />
                        {label}
                      </span>
                      {count !== null && (
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'var(--halo-chip-bg)',
                            color: 'var(--halo-muted)',
                          }}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom app badge */}
        <div
          className="mt-3 flex items-center gap-2.5 px-2.5 pt-3"
          style={{ borderTop: '1px solid var(--halo-border)' }}
        >
          <HaloOrb size={24} animated={false} />
          <div className="min-w-0">
            <div className="text-xs font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
              0 - Halo
            </div>
            <div className="truncate text-[10px]" style={{ color: 'var(--halo-muted)' }}>
              v1.0.0 · Local-first
            </div>
          </div>
        </div>
      </aside>

      {/* Right Content Pane */}
      <main className="min-w-0 flex-1 overflow-y-auto px-8 py-8 md:px-14">
        <div key={section} className="halo-tab-fade mx-auto max-w-3xl pb-12">
          {/* GENERAL */}
          {section === 'general' && (
            <div className="space-y-6">
              <div>
                <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  General
                </h1>
                <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                  Set your workspace layout, input behavior, and wire defaults.
                </p>
              </div>

              {/* Interface focus cards (Antigravity-style) */}
              <div>
                <h2 className="mb-3 mt-0 text-sm font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Interface Layout
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    {
                      id: 'general' as const,
                      title: 'Everyday & Research',
                      desc: 'Simple layout for writing, planning, research, and quick answers.',
                      icon: Briefcase,
                    },
                    {
                      id: 'coding' as const,
                      title: 'Coding & Apps',
                      desc: 'Full workspace for local code folders, agents, and live Play Previews.',
                      icon: Wrench,
                    },
                  ].map(({ id, title, desc, icon: Icon }) => {
                    const selected = generalPrefs.interfaceFocus === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateGeneralPrefs({ interfaceFocus: id })}
                        className="halo-press halo-card-lift rounded-xl p-4 text-left"
                        style={{
                          background: 'var(--halo-surface)',
                          border: selected
                            ? '1.5px solid #3B82F6'
                            : '1px solid var(--halo-border)',
                        }}
                      >
                        <Icon
                          className="mb-2.5 h-5 w-5"
                          style={{ color: selected ? '#3B82F6' : 'var(--halo-muted)' }}
                        />
                        <div className="text-sm font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                          {title}
                        </div>
                        <p className="mt-1 mb-0 text-xs leading-relaxed" style={{ color: 'var(--halo-muted)' }}>
                          {desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Input & Workspace settings */}
              <div>
                <h2 className="mb-3 mt-0 text-sm font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Input & Canvas Defaults
                </h2>
                <div className="halo-surface overflow-hidden rounded-xl">
                  <SettingRow
                    title="Default wire mode"
                    description="Auto lets the Lead AI route tasks; Manual lets you draw wires."
                  >
                    <div
                      className="flex rounded-lg p-0.5"
                      style={{ background: 'var(--halo-input)', border: '1px solid var(--halo-border)' }}
                    >
                      {(['auto', 'manual'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setWireMode(m)}
                          className="rounded-md px-3 py-1 text-xs font-medium transition"
                          style={{
                            background: wireMode === m ? 'var(--halo-surface)' : 'transparent',
                            color: wireMode === m ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                          }}
                        >
                          {m === 'auto' ? 'Auto Wire' : 'Manual Wire'}
                        </button>
                      ))}
                    </div>
                  </SettingRow>

                  <SettingRow
                    title="Send message"
                    description="Choose which key sends a prompt inside an AI card."
                  >
                    <div
                      className="flex rounded-lg p-0.5"
                      style={{ background: 'var(--halo-input)', border: '1px solid var(--halo-border)' }}
                    >
                      {([
                        { id: 'enter', label: 'Enter' },
                        { id: 'ctrl_enter', label: 'Ctrl+Enter' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateGeneralPrefs({ sendShortcut: opt.id })}
                          className="rounded-md px-3 py-1 text-xs font-medium transition"
                          style={{
                            background:
                              generalPrefs.sendShortcut === opt.id
                                ? 'var(--halo-surface)'
                                : 'transparent',
                            color:
                              generalPrefs.sendShortcut === opt.id
                                ? 'var(--halo-text-strong)'
                                : 'var(--halo-muted)',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>

                  <SettingRow
                    title="Parallel project drafts"
                    description="Run up to two independent workers in private copies. The lead reconciles edits. Turn off to queue folder tasks."
                  >
                    <ToggleSwitch
                      checked={generalPrefs.safeFolderEdits}
                      onChange={(v) => updateGeneralPrefs({ safeFolderEdits: v })}
                      label="Parallel project drafts"
                    />
                  </SettingRow>

                  <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium" style={{ color: 'var(--halo-text-strong)' }}>
                        Active project folder
                      </div>
                      <p className="mt-0.5 mb-0 truncate font-mono text-[11px]" style={{ color: 'var(--halo-muted)' }}>
                        {workspacePath ?? 'No folder selected yet'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void pickWorkspaceFolder().then((p) => {
                          if (p) setWorkspacePath(p);
                        })
                      }
                      className="halo-btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Choose Folder
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* APPEARANCE */}
          {section === 'appearance' && (
            <div className="space-y-6">
              <div>
                <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Appearance
                </h1>
                <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                  Choose your theme and customize how the canvas looks.
                </p>
              </div>

              <div>
                <h2 className="mb-3 mt-0 text-sm font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Theme
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <ThemePreviewCard
                    mode="system"
                    label="System"
                    subtitle="Matches Windows setting"
                    selected={themePreference === 'system'}
                    onSelect={() => setThemePreference('system')}
                  />
                  <ThemePreviewCard
                    mode="dark"
                    label="Dark"
                    subtitle="Easy on the eyes"
                    selected={themePreference === 'dark'}
                    onSelect={() => setThemePreference('dark')}
                  />
                  <ThemePreviewCard
                    mode="light"
                    label="Light"
                    subtitle="Bright clean canvas"
                    selected={themePreference === 'light'}
                    onSelect={() => setThemePreference('light')}
                  />
                </div>
              </div>

              <div>
                <h2 className="mb-3 mt-0 text-sm font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Canvas
                </h2>
                <div className="halo-surface overflow-hidden rounded-xl">
                  <SettingRow
                    title="Background grid"
                    description="Choose dots, lines, or a plain clean canvas."
                  >
                    <div
                      className="flex rounded-lg p-0.5"
                      style={{ background: 'var(--halo-input)', border: '1px solid var(--halo-border)' }}
                    >
                      {([
                        { id: 'dots', label: 'Dots' },
                        { id: 'lines', label: 'Lines' },
                        { id: 'none', label: 'Off' },
                      ] as { id: CanvasGridStyle; label: string }[]).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateGeneralPrefs({ canvasGrid: opt.id })}
                          className="rounded-md px-3 py-1 text-xs font-medium transition"
                          style={{
                            background:
                              generalPrefs.canvasGrid === opt.id
                                ? 'var(--halo-surface)'
                                : 'transparent',
                            color:
                              generalPrefs.canvasGrid === opt.id
                                ? 'var(--halo-text-strong)'
                                : 'var(--halo-muted)',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>

                  <SettingRow
                    title="Show MiniMap"
                    description="Show the floating navigator map in the bottom-right corner."
                  >
                    <ToggleSwitch
                      checked={generalPrefs.showMiniMap}
                      onChange={(v) => updateGeneralPrefs({ showMiniMap: v })}
                      label="Show MiniMap"
                    />
                  </SettingRow>

                  <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                    <div>
                      <div className="text-[13px] font-medium" style={{ color: 'var(--halo-text-strong)' }}>
                        Reduce motion
                      </div>
                      <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
                        Stop wire flow animations for a calmer look.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={generalPrefs.reducedMotion}
                      onChange={(v) => updateGeneralPrefs({ reducedMotion: v })}
                      label="Reduce motion"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PREFERENCES */}
          {section === 'preferences' && (
            <div className="space-y-6">
              <div>
                <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Preferences
                </h1>
                <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                  Personalize how AIs reply and share memory across your team.
                </p>
              </div>

              <div className="halo-surface overflow-hidden rounded-xl">
                <SettingRow
                  title="Display name"
                  description="Shown in the greeting before a conversation starts."
                >
                  <input
                    type="text"
                    value={generalPrefs.displayName}
                    onChange={(e) => updateGeneralPrefs({ displayName: e.target.value })}
                    placeholder="Your name"
                    className="halo-input w-44 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </SettingRow>

                <SettingRow
                  title="Reply style"
                  description="Applied to all AI cards on the canvas."
                >
                  <div
                    className="flex rounded-lg p-0.5"
                    style={{ background: 'var(--halo-input)', border: '1px solid var(--halo-border)' }}
                  >
                    {([
                      { id: 'concise', label: 'Concise' },
                      { id: 'balanced', label: 'Balanced' },
                      { id: 'detailed', label: 'Detailed' },
                    ] as { id: ReplyStyle; label: string }[]).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateGeneralPrefs({ replyStyle: opt.id })}
                        className="rounded-md px-3 py-1 text-xs font-medium transition"
                        style={{
                          background:
                            generalPrefs.replyStyle === opt.id
                              ? 'var(--halo-surface)'
                              : 'transparent',
                          color:
                            generalPrefs.replyStyle === opt.id
                              ? 'var(--halo-text-strong)'
                              : 'var(--halo-muted)',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </SettingRow>

                <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <AILogo brand="aion" size={20} color="#22D3EE" className="mt-0.5 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2 text-[13px] font-medium" style={{ color: 'var(--halo-text-strong)' }}>
                        <span>Aion Shared Memory</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            aionStatus?.installed
                              ? 'bg-emerald-500/12 text-emerald-500'
                              : 'opacity-60'
                          }`}
                        >
                          {aionStatus?.installed ? 'Vault ready' : 'Not found'}
                        </span>
                      </div>
                      <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
                        Let wired AIs share notes and save team results back to your Obsidian Aion
                        vault.
                      </p>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={aionEnabled}
                    onChange={setAionEnabled}
                    label="Aion Shared Memory"
                  />
                </div>
              </div>
            </div>
          )}

          {/* MODELS & EFFORT */}
          {section === 'models' && (
            <div className="space-y-6">
              <div>
                <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Models & Effort
                </h1>
                <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                  Pick the Lead AI, set how hard each AI thinks, and assign what each AI is best at.
                </p>
              </div>

              {/* Lead AI selector */}
              <div className="halo-surface rounded-xl p-4">
                <div className="text-[13px] font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Lead AI (Auto Wire mode)
                </div>
                <p className="mt-0.5 mb-3 text-xs" style={{ color: 'var(--halo-muted)' }}>
                  Handles splitting big tasks and handing subtasks to teammates.
                </p>
                <div className="flex flex-wrap gap-2">
                  {aiList.map((cfg) => {
                    const active = leadAi === cfg.id;
                    return (
                      <button
                        key={cfg.id}
                        type="button"
                        onClick={() => setLeadAi(cfg.id)}
                        className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition"
                        style={{
                          background: active ? 'var(--halo-chip-active-bg)' : 'var(--halo-chip-bg)',
                          border: active
                            ? '1px solid #3B82F6'
                            : '1px solid var(--halo-border)',
                          color: active ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                        }}
                      >
                        <AILogo brand={cfg.brand} size={14} color={cfg.color} />
                        {cfg.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Per-AI Effort, Model, Strengths & Instructions */}
              <div className="space-y-3">
                {aiList.map((cfg) => (
                  <div key={cfg.id} className="halo-surface rounded-xl p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <AILogo brand={cfg.brand} size={18} color={cfg.color} />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                              {cfg.name}
                            </span>
                            {leadAi === cfg.id && (
                              <span className="halo-cyan-pill rounded px-1.5 py-0.5 text-[10px] font-medium">
                                Lead
                              </span>
                            )}
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] uppercase"
                              style={{
                                background: 'var(--halo-chip-bg)',
                                color: 'var(--halo-muted)',
                              }}
                            >
                              {cfg.connectionKind}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Effort 4-way selector */}
                        <div
                          className="flex items-center rounded-lg p-0.5"
                          style={{
                            background: 'var(--halo-input)',
                            border: '1px solid var(--halo-border)',
                          }}
                          title="Thinking effort level"
                        >
                          {EFFORT_ORDER.map((level) => (
                            <button
                              key={level}
                              type="button"
                              onClick={() => setProviderEffort(cfg.id, level)}
                              className="rounded-md px-2.5 py-1 text-[11px] font-medium transition"
                              style={{
                                background:
                                  cfg.effort === level ? 'var(--halo-surface)' : 'transparent',
                                color:
                                  cfg.effort === level
                                    ? 'var(--halo-text-strong)'
                                    : 'var(--halo-muted)',
                              }}
                            >
                              {EFFORT_LABELS[level]}
                            </button>
                          ))}
                        </div>

                        {cfg.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomAI(cfg.id)}
                            title={`Remove ${cfg.name}`}
                            className="rounded p-1.5 text-red-400 transition hover:bg-red-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {ALL_STRENGTHS.map((tag) => {
                        const selected = cfg.strengths.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleStrength(cfg.id, tag)}
                            className="rounded-md px-2 py-1 text-[11px] font-medium transition"
                            style={{
                              background: selected
                                ? 'var(--halo-chip-active-bg)'
                                : 'var(--halo-chip-bg)',
                              border: selected
                                ? '1px solid var(--halo-border-strong)'
                                : '1px solid var(--halo-border)',
                              color: selected ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                            }}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[10px] font-medium" style={{ color: 'var(--halo-muted)' }}>
                          Model override (optional)
                        </label>
                        <input
                          type="text"
                          value={cfg.model ?? ''}
                          onChange={(e) => setProviderModel(cfg.id, e.target.value)}
                          placeholder="Default model"
                          className="halo-input w-full rounded-lg px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[10px] font-medium" style={{ color: 'var(--halo-muted)' }}>
                          Custom instructions
                        </label>
                        <input
                          type="text"
                          value={cfg.customInstructions}
                          onChange={(e) => setCustomInstructions(cfg.id, e.target.value)}
                          placeholder={`How ${cfg.name} should work...`}
                          className="halo-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PLUGINS */}
          {section === 'plugins' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                    Plugins
                  </h1>
                  <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                    Manage installed plugins detected on your PC or add custom ones.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingPlugin((v) => !v)}
                    className="halo-cyan-pill flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Plugin
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshExtensions()}
                    disabled={scanningExtensions}
                    className="halo-btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanningExtensions ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {addingPlugin && (
                <div className="halo-surface space-y-2.5 rounded-xl p-4">
                  <input
                    type="text"
                    placeholder="Plugin name"
                    value={pluginDraft.name}
                    onChange={(e) => setPluginDraft((d) => ({ ...d, name: e.target.value }))}
                    className="halo-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Short description"
                    value={pluginDraft.description}
                    onChange={(e) => setPluginDraft((d) => ({ ...d, description: e.target.value }))}
                    className="halo-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Local folder path (optional)"
                    value={pluginDraft.path}
                    onChange={(e) => setPluginDraft((d) => ({ ...d, path: e.target.value }))}
                    className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddingPlugin(false)}
                      className="halo-btn-ghost h-8 rounded-lg px-3 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!pluginDraft.name.trim()) return;
                        addCustomPlugin(pluginDraft);
                        setPluginDraft({ name: '', description: '', path: '' });
                        setAddingPlugin(false);
                      }}
                      className="halo-cyan-pill h-8 rounded-lg px-3.5 text-xs font-semibold"
                    >
                      Save Plugin
                    </button>
                  </div>
                </div>
              )}

              <div className="halo-surface overflow-hidden rounded-xl">
                {plugins.length === 0 ? (
                  <div className="p-8 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                    No plugins found yet. Click <strong>Add Plugin</strong> to add one.
                  </div>
                ) : (
                  plugins.map((plugin, idx) => (
                    <div
                      key={plugin.id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                      style={
                        idx < plugins.length - 1
                          ? { borderBottom: '1px solid var(--halo-border)' }
                          : undefined
                      }
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                            {plugin.name}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] uppercase"
                            style={{ background: 'var(--halo-chip-bg)', color: 'var(--halo-muted)' }}
                          >
                            {plugin.source}
                          </span>
                        </div>
                        <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
                          {plugin.description}
                        </p>
                        <div className="mt-0.5 truncate font-mono text-[10px]" style={{ color: 'var(--halo-subtle)' }}>
                          {plugin.path}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {plugin.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomPlugin(plugin.id)}
                            className="rounded p-1.5 text-red-400 hover:bg-red-500/15"
                            title="Delete plugin"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <ToggleSwitch
                          checked={plugin.enabled}
                          onChange={() => togglePlugin(plugin.id)}
                          label={`Toggle ${plugin.name}`}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* MCP SERVERS */}
          {section === 'mcp' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                    MCP Servers
                  </h1>
                  <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                    Server names found across Aion, Antigravity, Codex, and Claude. Secrets are
                    never read.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingMcp((v) => !v)}
                    className="halo-cyan-pill flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Server
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshExtensions()}
                    disabled={scanningExtensions}
                    className="halo-btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanningExtensions ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {addingMcp && (
                <div className="halo-surface space-y-2.5 rounded-xl p-4">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      placeholder="Server name"
                      value={mcpDraft.name}
                      onChange={(e) => setMcpDraft((d) => ({ ...d, name: e.target.value }))}
                      className="halo-input rounded-lg px-3 py-2 text-xs sm:col-span-2"
                    />
                    <select
                      value={mcpDraft.transport}
                      onChange={(e) =>
                        setMcpDraft((d) => ({
                          ...d,
                          transport: e.target.value as 'stdio' | 'http',
                        }))
                      }
                      className="halo-input rounded-lg px-2.5 py-2 text-xs"
                    >
                      <option value="stdio">stdio</option>
                      <option value="http">http</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Command or server URL"
                    value={mcpDraft.command}
                    onChange={(e) => setMcpDraft((d) => ({ ...d, command: e.target.value }))}
                    className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddingMcp(false)}
                      className="halo-btn-ghost h-8 rounded-lg px-3 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!mcpDraft.name.trim()) return;
                        addCustomMcp(mcpDraft);
                        setMcpDraft({ name: '', command: '', transport: 'stdio' });
                        setAddingMcp(false);
                      }}
                      className="halo-cyan-pill h-8 rounded-lg px-3.5 text-xs font-semibold"
                    >
                      Save Server
                    </button>
                  </div>
                </div>
              )}

              <div className="halo-surface overflow-hidden rounded-xl">
                {mcpServers.length === 0 ? (
                  <div className="p-8 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                    No MCP servers detected yet. Click <strong>Add Server</strong> to add one.
                  </div>
                ) : (
                  mcpServers.map((srv, idx) => (
                    <div
                      key={srv.id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                      style={
                        idx < mcpServers.length - 1
                          ? { borderBottom: '1px solid var(--halo-border)' }
                          : undefined
                      }
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {srv.source === 'aion' && <AILogo brand="aion" size={14} color="#22D3EE" />}
                          <span className="text-[13px] font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                            {srv.name}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] uppercase"
                            style={{ background: 'var(--halo-chip-bg)', color: 'var(--halo-muted)' }}
                          >
                            {srv.source}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-mono"
                            style={{ background: 'var(--halo-chip-bg)', color: 'var(--halo-subtle)' }}
                          >
                            {srv.transport}
                          </span>
                        </div>
                        {srv.command && (
                          <div className="mt-0.5 truncate font-mono text-[11px]" style={{ color: 'var(--halo-subtle)' }}>
                            {srv.command}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {srv.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomMcp(srv.id)}
                            className="rounded p-1.5 text-red-400 hover:bg-red-500/15"
                            title="Delete server"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <ToggleSwitch
                          checked={srv.enabled}
                          onChange={() => toggleMcpServer(srv.id)}
                          label={`Toggle ${srv.name}`}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SKILLS */}
          {section === 'skills' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                    Skills
                  </h1>
                  <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                    Turn skills on to pass their guidance to AIs when you run prompts.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingSkill((v) => !v)}
                    className="halo-cyan-pill flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Skill
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshExtensions()}
                    disabled={scanningExtensions}
                    className="halo-btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanningExtensions ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="halo-input flex items-center gap-2 rounded-xl px-3 py-2">
                <Search className="h-3.5 w-3.5 opacity-60" />
                <input
                  type="text"
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                  placeholder="Filter skills..."
                  className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
                  style={{ color: 'var(--halo-text-strong)' }}
                />
              </div>

              {addingSkill && (
                <div className="halo-surface space-y-2.5 rounded-xl p-4">
                  <input
                    type="text"
                    placeholder="Skill name (e.g. Clean UI Reviewer)"
                    value={skillDraft.name}
                    onChange={(e) => setSkillDraft((d) => ({ ...d, name: e.target.value }))}
                    className="halo-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Short description"
                    value={skillDraft.description}
                    onChange={(e) => setSkillDraft((d) => ({ ...d, description: e.target.value }))}
                    className="halo-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <textarea
                    rows={3}
                    placeholder="Instructions sent to AIs when this skill is enabled..."
                    value={skillDraft.instructions}
                    onChange={(e) => setSkillDraft((d) => ({ ...d, instructions: e.target.value }))}
                    className="halo-input w-full resize-none rounded-lg px-3 py-2 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddingSkill(false)}
                      className="halo-btn-ghost h-8 rounded-lg px-3 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!skillDraft.name.trim()) return;
                        addCustomSkill(skillDraft);
                        setSkillDraft({ name: '', description: '', instructions: '' });
                        setAddingSkill(false);
                      }}
                      className="halo-cyan-pill h-8 rounded-lg px-3.5 text-xs font-semibold"
                    >
                      Save Skill
                    </button>
                  </div>
                </div>
              )}

              <div className="halo-surface overflow-hidden rounded-xl">
                {filteredSkills.length === 0 ? (
                  <div className="p-8 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
                    No skills match your filter.
                  </div>
                ) : (
                  filteredSkills.map((sk, idx) => (
                    <div
                      key={sk.id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                      style={
                        idx < filteredSkills.length - 1
                          ? { borderBottom: '1px solid var(--halo-border)' }
                          : undefined
                      }
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                            {sk.name}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] uppercase"
                            style={{ background: 'var(--halo-chip-bg)', color: 'var(--halo-muted)' }}
                          >
                            {sk.source}
                          </span>
                        </div>
                        <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
                          {sk.description}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {sk.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomSkill(sk.id)}
                            className="rounded p-1.5 text-red-400 hover:bg-red-500/15"
                            title="Delete skill"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <ToggleSwitch
                          checked={sk.enabled}
                          onChange={() => toggleSkill(sk.id)}
                          label={`Toggle ${sk.name}`}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* CONNECTIONS & APPS */}
          {section === 'connections' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="m-0 text-2xl font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                    Providers & Apps
                  </h1>
                  <p className="mt-1 mb-0 text-sm" style={{ color: 'var(--halo-muted)' }}>
                    Choose how each AI connects and check your accounts.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAddAiOpen(true)}
                    className="halo-cyan-pill flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Any AI
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void refreshProviders();
                      void refreshAccountsUsage();
                    }}
                    disabled={scanningProviders || loadingAccounts}
                    className="halo-btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        scanningProviders || loadingAccounts ? 'animate-spin' : ''
                      }`}
                    />
                    Refresh
                  </button>
                </div>
              </div>

              <AntigravityRoutes />

              <div className="halo-surface overflow-hidden rounded-xl">
                <div
                  className="px-4 py-3.5"
                  style={{ borderBottom: '1px solid var(--halo-border)' }}
                >
                  <div className="text-[13px] font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                    Your AI Subscriptions (No API Key Needed)
                  </div>
                  <p className="mt-0.5 mb-0 text-xs" style={{ color: 'var(--halo-muted)' }}>
                    Use your signed-in Claude, Codex, Gemini, or Antigravity account directly.
                  </p>
                </div>

                {accountsUsage.length === 0 ? (
                  <div className="px-4 py-5 text-xs" style={{ color: 'var(--halo-muted)' }}>
                    {loadingAccounts
                      ? 'Checking signed-in accounts...'
                      : 'Click Refresh to check local AI subscriptions.'}
                  </div>
                ) : (
                  accountsUsage.map((acct, idx) => {
                    const meta = ACCOUNT_BRAND[acct.id] ?? {
                      brand: 'custom' as BrandIcon,
                      color: '#64748B',
                    };
                    const pillClass = acct.loggedIn
                      ? 'bg-emerald-500/12 text-emerald-500'
                      : acct.installed
                        ? 'bg-amber-500/14 text-amber-500'
                        : 'opacity-65';

                    return (
                      <div
                        key={acct.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                        style={
                          idx < accountsUsage.length - 1
                            ? { borderBottom: '1px solid var(--halo-border)' }
                            : undefined
                        }
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <AILogo brand={meta.brand} size={15} color={meta.color} />
                            <span
                              className="text-[13px] font-medium"
                              style={{ color: 'var(--halo-text-strong)' }}
                            >
                              {acct.name}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${pillClass}`}
                              style={
                                !acct.loggedIn && !acct.installed
                                  ? {
                                      background: 'var(--halo-chip-bg)',
                                      color: 'var(--halo-muted)',
                                    }
                                  : undefined
                              }
                            >
                              {acct.planLabel}
                            </span>
                          </div>
                          <div
                            className="mt-0.5 truncate text-[11px]"
                            style={{ color: 'var(--halo-subtle)' }}
                            title={formatAccountSubtitle(acct)}
                          >
                            {formatAccountSubtitle(acct)}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {acct.installed && acct.canLogin && !acct.loggedIn ? (
                            <button
                              type="button"
                              disabled={launchingAccountId === acct.id}
                              onClick={() => void handleAccountLogin(acct.id, acct.name)}
                              className="halo-cyan-pill halo-press h-7 rounded-lg px-3 text-[11px] font-semibold disabled:opacity-55"
                            >
                              {launchingAccountId === acct.id ? 'Opening...' : 'Sign In'}
                            </button>
                          ) : acct.installed && acct.canLogin && acct.loggedIn ? (
                            <button
                              type="button"
                              disabled={launchingAccountId === acct.id}
                              onClick={() => void handleAccountLogin(acct.id, acct.name)}
                              className="halo-btn-ghost halo-press h-7 rounded-lg px-2.5 text-[11px] font-medium disabled:opacity-55"
                            >
                              {launchingAccountId === acct.id ? 'Opening...' : 'Switch / Re-login'}
                            </button>
                          ) : !acct.installed ? (
                            <span
                              className="rounded-md px-2 py-0.5 text-[11px] font-medium opacity-60"
                              style={{
                                background: 'var(--halo-chip-bg)',
                                color: 'var(--halo-muted)',
                              }}
                            >
                              Not found
                            </span>
                          ) : (
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                acct.loggedIn
                                  ? 'bg-emerald-500/12 text-emerald-500'
                                  : 'opacity-70'
                              }`}
                            >
                              {acct.loggedIn ? 'Signed in' : 'Installed'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {loginMessage && (
                  <div
                    className="px-4 py-2.5 text-xs"
                    style={{
                      borderTop: '1px solid var(--halo-border)',
                      background: 'var(--halo-input)',
                      color: loginMessage.isError ? '#EF4444' : 'var(--halo-muted)',
                    }}
                  >
                    {loginMessage.text}
                  </div>
                )}
              </div>

              <div className="halo-surface overflow-hidden rounded-xl">
                {providerStatuses.map((status, idx) => (
                  <div
                    key={status.id}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                    style={
                      idx < providerStatuses.length - 1
                        ? { borderBottom: '1px solid var(--halo-border)' }
                        : undefined
                    }
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[13px] font-medium" style={{ color: 'var(--halo-text-strong)' }}>
                        <AILogo
                          brand={
                            status.id === 'claude'
                              ? 'claude'
                              : status.id === 'codex'
                                ? 'codex'
                                : status.id === 'gemini'
                                  ? 'gemini'
                                  : status.id === 'agy'
                                    ? 'agy'
                                    : status.id === 'aion'
                                      ? 'aion'
                                      : 'custom'
                          }
                          size={15}
                        />
                        <span>{status.name}</span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px]" style={{ color: 'var(--halo-subtle)' }}>
                        {status.path ?? status.detail ?? 'Not found'}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        status.installed ? 'bg-emerald-500/12 text-emerald-500' : 'opacity-60'
                      }`}
                    >
                      {status.installed ? 'Installed' : 'Missing'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="halo-surface rounded-xl p-4">
                <div className="mb-1 text-[13px] font-semibold" style={{ color: 'var(--halo-text-strong)' }}>
                  Optional API Keys
                </div>
                <p className="mt-0 mb-3 text-xs" style={{ color: 'var(--halo-muted)' }}>
                  Only needed if you aren&apos;t using your signed-in CLI plan. Adding a key switches
                  ChatGPT, Claude App, or Gemini App to direct API replies. Keys stay local on your
                  PC.
                </p>
                <div className="space-y-3">
                  {API_FIELDS.map(({ key, label, placeholder }) => (
                    <div key={key}>
                      <label className="mb-1 block text-[11px] font-medium" style={{ color: 'var(--halo-text)' }}>
                        {label}
                      </label>
                      <input
                        type="password"
                        value={apiKeys[key]}
                        onChange={(e) => setApiKey(key, e.target.value)}
                        placeholder={placeholder}
                        className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function AntigravityRoutes() {
  const roles = useHaloStore(s => s.roleConfigs);
  const setModel = useHaloStore(s => s.setAgyModel);
  const busy = useHaloStore(s => Object.keys(s.runProgress).length > 0);
  const [models, setModels] = useState<[string, string][]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    listAgyModels().then(list => {
      if (current) setModels(list);
    }).catch(err => {
      if (current) { setModels([]); setError(String(err)); }
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [attempt]);

  const ids = ['claude', 'gemini'] as const;
  const options = (id: typeof ids[number]) => models.filter(([key]) => key.startsWith(id + '-'));
  const preferred = (id: typeof ids[number]) => {
    const available = options(id);
    return available.find(([key]) => key.endsWith('-low') &&
      (id === 'gemini' || key.includes('sonnet'))) ?? available[0];
  };
  const canUseBoth = ids.every(id => roles[id]?.connectionKind === 'cli' && preferred(id) && !roles[id].agyModel);
  return (
    <section className="halo-surface rounded-xl p-4" aria-label="Antigravity connections">
      <div className="flex items-center gap-2">
        <AILogo brand="agy" size={17} />
        <h2 className="m-0 flex-1 text-[14px] font-semibold" style={{color:'var(--halo-text-strong)'}}>Claude and Gemini via Antigravity</h2>
        <button type="button" disabled={loading} title="Refresh Antigravity models"
          onClick={() => setAttempt(v => v + 1)} className="halo-btn-ghost rounded-lg p-1.5">
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      <p className="mb-3 mt-1 text-xs leading-relaxed" style={{color:'var(--halo-muted)'}}>
        Choose a model to send that card’s future prompts and context through your Antigravity account. Choose Native CLI to switch back.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {ids.map(id => {
          const current = roles[id]?.agyModel ?? '';
          const available = options(id);
          return (
            <label className="min-w-0 text-xs font-medium" key={id}>
              {roles[id]?.name}
              <select className="halo-input mt-1 block w-full truncate rounded-lg px-2 py-2 text-xs"
                aria-label={`${roles[id]?.name} connection`} value={current}
                disabled={busy || roles[id]?.connectionKind !== 'cli'}
                onChange={e => setModel(id, e.target.value)}>
                <option value="">Native CLI</option>
                {current && !available.some(([key]) => key === current) &&
                  <option value={current}>{current} · {loading ? 'checking' : 'unavailable'}</option>}
                {available.map(([key, title]) => <option key={key} value={key}>{title} · Agy</option>)}
              </select>
            </label>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs" style={{color:'var(--halo-muted)'}}>
        <span role="status">{busy ? 'Finish the active run to change connections.' : loading ? 'Looking up models…' :
          error || (models.length ? `${models.length} models listed by Antigravity` : 'No compatible models found.')}</span>
        {canUseBoth && !loading && <button type="button" disabled={busy}
          className="halo-cyan-pill rounded-lg px-3 py-2 font-medium disabled:opacity-50"
          title={ids.map(id => preferred(id)?.[1]).join(' + ')}
          onClick={() => ids.forEach(id => { const pick = preferred(id); if (pick) setModel(id, pick[0]); })}>
          Use both via Agy
        </button>}
      </div>
    </section>
  );
}
