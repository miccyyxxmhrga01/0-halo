import { create } from 'zustand';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import type {
  AIRoleConfig,
  ApiKeySettings,
  ApiProviderKind,
  BrandIcon,
  CardMessage,
  ConnectionKind,
  Conversation,
  EffortLevel,
  GeneralPreferences,
  HaloEdge,
  HaloNode,
  McpServerItem,
  OutputNodeData,
  OutputTab,
  PluginItem,
  ProviderId,
  ProviderStatus,
  ResolvedTheme,
  SettingsSectionId,
  SkillItem,
  StrengthTag,
  StreamEventPayload,
  ThemePreference,
  TraceEntry,
  WindowRole,
  WireMode,
  WorkspaceChanges,
} from '../types/halo';
import {
  cancelAiRun,
  deleteConversationDb,
  detectExtensions,
  detectProviders,
  getWorkspaceChanges,
  loadConversationsDb,
  openExternalTarget,
  queryAionMemory,
  runAiPrompt,
  saveConversationDb,
  saveOutputToAion,
} from '../lib/tauriBridge';
import {
  extractPreviewHtml,
  formatAionContextBlock,
  parseDelegations,
  summarizeText,
} from '../lib/orchestratorUtils';

const STORAGE_KEY = 'o_halo_prefs_v3';
const LEGACY_STORAGE_KEY = 'o_halo_prefs_v2';

export const ALL_STRENGTHS: StrengthTag[] = [
  'Planning',
  'Frontend/UI',
  'Backend',
  'Debugging',
  'Research',
  'Code Review',
];

export const EFFORT_ORDER: EffortLevel[] = ['low', 'medium', 'high', 'max'];

const DEFAULT_AI_WIN_W = 360;
const DEFAULT_AI_WIN_H = 300;
const WORKER_WIN_W = 340;
const WORKER_WIN_H = 290;
const OUTPUT_WIN_W = 480;
const OUTPUT_WIN_H = 240;

const DEFAULT_GENERAL_PREFS: GeneralPreferences = {
  displayName: 'Mic',
  interfaceFocus: 'coding',
  sendShortcut: 'enter',
  safeFolderEdits: true,
  replyStyle: 'concise',
  canvasGrid: 'dots',
  showMiniMap: true,
  reducedMotion: false,
};

const DEFAULT_ROLES: Record<ProviderId, AIRoleConfig> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    brand: 'claude',
    color: '#D97757',
    enabled: true,
    effort: 'high',
    connectionKind: 'cli',
    cliCommand: 'claude',
    apiProvider: 'anthropic',
    strengths: ['Planning', 'Code Review'],
    customInstructions: 'Break down big tasks clearly and double-check edge cases.',
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    brand: 'codex',
    color: '#10A37F',
    enabled: true,
    effort: 'medium',
    connectionKind: 'cli',
    cliCommand: 'codex',
    apiProvider: 'openai',
    strengths: ['Backend', 'Debugging'],
    customInstructions: 'Write clean, tested code edits focused on the task.',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    brand: 'gemini',
    color: '#4E8CFF',
    enabled: true,
    effort: 'medium',
    connectionKind: 'cli',
    cliCommand: 'gemini',
    apiProvider: 'gemini_api',
    strengths: ['Research', 'Frontend/UI'],
    customInstructions: 'Gather context quickly and craft clean, usable UI concepts.',
  },
  agy: {
    id: 'agy',
    name: 'Agy',
    brand: 'agy',
    color: '#A78BFA',
    enabled: true,
    effort: 'high',
    connectionKind: 'cli',
    cliCommand: 'agy',
    strengths: ['Frontend/UI', 'Backend'],
    customInstructions: 'Build end-to-end features and verify outputs before finishing.',
  },
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    brand: 'chatgpt',
    color: '#10A37F',
    enabled: true,
    effort: 'medium',
    connectionKind: 'app',
    apiProvider: 'openai',
    apiBaseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    appUrl: 'https://chatgpt.com',
    strengths: ['Planning', 'Research'],
    customInstructions: 'Give clear, practical ideas and structured explanations.',
  },
  claude_app: {
    id: 'claude_app',
    name: 'Claude App',
    brand: 'claude',
    color: '#D97757',
    enabled: true,
    effort: 'medium',
    connectionKind: 'app',
    apiProvider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    appUrl: 'https://claude.ai',
    strengths: ['Planning', 'Code Review'],
    customInstructions: 'Review logic carefully and write clean, clear solutions.',
  },
  gemini_app: {
    id: 'gemini_app',
    name: 'Gemini App',
    brand: 'gemini',
    color: '#4E8CFF',
    enabled: true,
    effort: 'medium',
    connectionKind: 'app',
    apiProvider: 'gemini_api',
    model: 'gemini-2.5-flash',
    appUrl: 'https://gemini.google.com',
    strengths: ['Research', 'Frontend/UI'],
    customInstructions: 'Explore options fast and summarize key takeaways.',
  },
};

interface PersistedPrefs {
  themePreference?: ThemePreference;
  theme?: ResolvedTheme;
  leadAi?: ProviderId;
  aionEnabled?: boolean;
  roleConfigs?: Record<ProviderId, Partial<AIRoleConfig> & { id: ProviderId; name: string }>;
  apiKeys?: ApiKeySettings;
  generalPrefs?: Partial<GeneralPreferences>;
  plugins?: PluginItem[];
  mcpServers?: McpServerItem[];
  skills?: SkillItem[];
  projects?: string[];
  extensionToggles?: {
    plugins?: Record<string, boolean>;
    mcp?: Record<string, boolean>;
    skills?: Record<string, boolean>;
  };
}

function loadPrefs(): PersistedPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedPrefs;
  } catch {
    return {};
  }
}

function savePrefs(prefs: PersistedPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  return pref === 'system' ? getSystemTheme() : pref;
}

function applyThemeToDom(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  document.documentElement.classList.toggle('light', resolved === 'light');
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function nodeWidth(node: HaloNode, fallback: number): number {
  const w = (node.style as { width?: number } | undefined)?.width ?? node.measured?.width;
  return typeof w === 'number' && w > 0 ? w : fallback;
}

function nodeHeight(node: HaloNode, fallback: number): number {
  const h = (node.style as { height?: number } | undefined)?.height ?? node.measured?.height;
  return typeof h === 'number' && h > 0 ? h : fallback;
}

function makeWindowId(providerId: ProviderId): string {
  return `win-${providerId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

function resolveApiKey(cfg: AIRoleConfig, keys: ApiKeySettings): string {
  if (cfg.apiProvider === 'openai') return keys.openai.trim();
  if (cfg.apiProvider === 'anthropic') return keys.anthropic.trim();
  if (cfg.apiProvider === 'gemini_api') return keys.gemini_api.trim();
  return (keys.custom[cfg.id] ?? '').trim();
}

function resolveEffectiveMode(cfg: AIRoleConfig, keys: ApiKeySettings): ConnectionKind {
  if (cfg.connectionKind === 'app' && cfg.apiProvider) {
    const key = resolveApiKey(cfg, keys);
    if (key) return 'api';
  }
  return cfg.connectionKind;
}

function createEmptyOutputData(): OutputNodeData {
  return {
    title: 'Output',
    hasOutput: false,
    summary: '',
    answerMarkdown: '',
    previewHtml: '',
    trace: [],
    savedToAion: false,
  };
}

// Start cleanly with ONE active Lead AI window (zero pre-spawned clutter)
function createInitialNodes(
  leadAi: ProviderId,
  roles: Record<ProviderId, AIRoleConfig>
): HaloNode[] {
  const cfg = roles[leadAi] ?? Object.values(roles)[0] ?? DEFAULT_ROLES.claude;
  return [
    {
      id: 'win-lead-1',
      type: 'aiCard',
      position: { x: 360, y: 70 },
      style: { width: DEFAULT_AI_WIN_W, height: DEFAULT_AI_WIN_H },
      data: {
        providerId: cfg.id,
        label: cfg.name,
        color: cfg.color,
        effort: cfg.effort,
        connectedToWork: true,
        windowRole: 'lead',
        spawnedBy: null,
        status: 'idle',
        draft: '',
        messages: [],
        pendingHandoffPrompt: null,
        activeRunId: null,
      },
    },
  ];
}

function createConversation(
  id: string,
  title: string,
  wireMode: WireMode,
  leadAi: ProviderId,
  roles: Record<ProviderId, AIRoleConfig>,
  workspacePath: string | null = null,
  hasStarted = false
): Conversation {
  return {
    id,
    title,
    updatedAt: 'Just now',
    workspacePath,
    wireMode,
    hasStarted,
    nodes: createInitialNodes(leadAi, roles),
    edges: [],
  };
}

export interface AddCustomAIPayload {
  name: string;
  color: string;
  brand: BrandIcon;
  connectionKind: ConnectionKind;
  cliCommand?: string;
  apiProvider?: ApiProviderKind;
  apiBaseUrl?: string;
  model?: string;
  apiKey?: string;
  appUrl?: string;
  strengths: StrengthTag[];
}

export interface SpawnWindowOptions {
  connectedToWork?: boolean;
  windowRole?: WindowRole;
  position?: { x: number; y: number };
  spawnedBy?: string | null;
  effort?: EffortLevel;
  width?: number;
  height?: number;
  skipAutoWire?: boolean;
}

interface HaloState {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  generalPrefs: GeneralPreferences;
  conversations: Conversation[];
  activeConversationId: string;
  nodes: HaloNode[];
  edges: HaloEdge[];
  wireMode: WireMode;
  defaultNewWindowTogether: boolean;
  leadAi: ProviderId;
  roleConfigs: Record<ProviderId, AIRoleConfig>;
  aionEnabled: boolean;
  workspacePath: string | null;
  workspaceChanges: WorkspaceChanges | null;
  loadingChanges: boolean;
  savingToAion: boolean;
  projects: string[];
  providerStatuses: ProviderStatus[];
  scanningProviders: boolean;
  plugins: PluginItem[];
  mcpServers: McpServerItem[];
  skills: SkillItem[];
  scanningExtensions: boolean;
  apiKeys: ApiKeySettings;
  settingsOpen: boolean;
  settingsSection: SettingsSectionId;
  sidebarOpen: boolean;
  addAiOpen: boolean;
  outputExpanded: boolean;
  outputTab: OutputTab;
  focusRequest: { nodeId: string; fitAll?: boolean; nonce: number } | null;

  // Actions
  setThemePreference: (pref: ThemePreference) => void;
  syncSystemTheme: () => void;
  updateGeneralPrefs: (patch: Partial<GeneralPreferences>) => void;
  hydrateConversations: () => Promise<void>;
  refreshWorkspaceChanges: () => Promise<void>;
  saveCurrentOutputToAion: () => Promise<void>;
  refreshProviders: () => Promise<void>;
  refreshExtensions: () => Promise<void>;
  togglePlugin: (id: string) => void;
  addCustomPlugin: (payload: { name: string; description: string; path: string }) => void;
  removeCustomPlugin: (id: string) => void;
  toggleMcpServer: (id: string) => void;
  addCustomMcp: (payload: { name: string; command: string; transport: 'stdio' | 'http' }) => void;
  removeCustomMcp: (id: string) => void;
  toggleSkill: (id: string) => void;
  addCustomSkill: (payload: { name: string; description: string; instructions: string }) => void;
  removeCustomSkill: (id: string) => void;
  handleStreamEvent: (ev: StreamEventPayload) => void;
  onNodesChange: (changes: NodeChange<HaloNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<HaloEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  removeEdge: (edgeId: string) => void;
  setWireMode: (mode: WireMode) => void;
  setDefaultNewWindowTogether: (together: boolean) => void;
  setLeadAi: (id: ProviderId) => void;
  setProviderEffort: (id: ProviderId, effort: EffortLevel) => void;
  setProviderModel: (id: ProviderId, model: string) => void;
  toggleStrength: (id: ProviderId, tag: StrengthTag) => void;
  setCustomInstructions: (id: ProviderId, text: string) => void;
  setProviderEnabled: (id: ProviderId, enabled: boolean) => void;
  setAionEnabled: (enabled: boolean) => void;
  setWorkspacePath: (path: string | null) => void;
  setApiKey: (key: 'openai' | 'anthropic' | 'gemini_api', value: string) => void;
  setCustomApiKey: (providerId: ProviderId, value: string) => void;
  addCustomAI: (payload: AddCustomAIPayload) => void;
  removeCustomAI: (id: ProviderId) => void;
  setSettingsOpen: (open: boolean, section?: SettingsSectionId) => void;
  toggleSidebar: () => void;
  setAddAiOpen: (open: boolean) => void;
  setOutputExpanded: (expanded: boolean, tab?: OutputTab) => void;
  setOutputTab: (tab: OutputTab) => void;
  markSavedToAion: () => void;
  updateNodeDraft: (nodeId: string, draft: string) => void;
  setNodeEffort: (nodeId: string, effort: EffortLevel) => void;
  setNodeProvider: (nodeId: string, providerId: ProviderId) => void;
  setNodeConnected: (nodeId: string, connected: boolean) => void;
  toggleNodeConnected: (nodeId: string) => void;
  spawnAIWindow: (providerId: ProviderId, options?: SpawnWindowOptions) => string;
  closeWindow: (nodeId: string) => void;
  submitNodePrompt: (nodeId: string) => Promise<void>;
  stopNodeRun: (nodeId: string) => Promise<void>;
  openAppHandoff: (nodeId: string) => Promise<void>;
  submitAppReply: (nodeId: string, replyText: string) => Promise<void>;
  requestFocusNode: (nodeId: string) => void;
  newConversation: (workspacePath?: string | null) => void;
  startConversationWithPrompt: (prompt: string, targetAiId?: ProviderId) => Promise<void>;
  openCanvasDirect: () => void;
  showHomeOverlay: () => void;
  addProjectFolder: (path: string) => void;
  switchConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  deleteConversation: (id: string) => void;
}

const persisted = loadPrefs();
const initialThemePref: ThemePreference =
  persisted.themePreference === 'system' ||
  persisted.themePreference === 'light' ||
  persisted.themePreference === 'dark'
    ? persisted.themePreference
    : persisted.theme === 'light'
      ? 'light'
      : 'dark';
const initialResolved = resolveTheme(initialThemePref);
applyThemeToDom(initialResolved);

const initialRoles: Record<ProviderId, AIRoleConfig> = { ...DEFAULT_ROLES };
if (persisted.roleConfigs) {
  for (const [id, partial] of Object.entries(persisted.roleConfigs)) {
    const base = DEFAULT_ROLES[id];
    if (base) {
      initialRoles[id] = { ...base, ...partial, effort: partial.effort ?? base.effort };
    } else {
      initialRoles[id] = {
        brand: 'custom',
        color: '#64748B',
        enabled: true,
        effort: 'medium',
        connectionKind: 'api',
        strengths: [],
        customInstructions: '',
        ...partial,
      } as AIRoleConfig;
    }
  }
}

const initialLead: ProviderId =
  persisted.leadAi && initialRoles[persisted.leadAi] ? persisted.leadAi : 'claude';
const initialKeys: ApiKeySettings = {
  openai: persisted.apiKeys?.openai ?? '',
  anthropic: persisted.apiKeys?.anthropic ?? '',
  gemini_api: persisted.apiKeys?.gemini_api ?? '',
  custom: persisted.apiKeys?.custom ?? {},
};
const initialGeneral: GeneralPreferences = {
  ...DEFAULT_GENERAL_PREFS,
  ...(persisted.generalPrefs ?? {}),
};
const initialConv = createConversation(
  'conv-1',
  'New chat',
  'auto',
  initialLead,
  initialRoles
);

function syncActiveConversation(
  conversations: Conversation[],
  activeId: string,
  patch: Partial<Conversation>
): Conversation[] {
  const updated = conversations.map((c) => (c.id === activeId ? { ...c, ...patch } : c));
  const active = updated.find((c) => c.id === activeId);
  if (active) {
    schedulePersistConversation(active);
  }
  return updated;
}

let persistTimer: number | null = null;
function schedulePersistConversation(conv: Conversation) {
  if (typeof window === 'undefined') return;
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
  }
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    void saveConversationDb(conv);
  }, 400);
}

function persistState(
  s: Pick<
    HaloState,
    | 'themePreference'
    | 'leadAi'
    | 'aionEnabled'
    | 'roleConfigs'
    | 'apiKeys'
    | 'generalPrefs'
    | 'plugins'
    | 'mcpServers'
    | 'skills'
    | 'projects'
  >
) {
  const pluginToggles: Record<string, boolean> = {};
  s.plugins.forEach((p) => {
    pluginToggles[p.id] = p.enabled;
  });
  const mcpToggles: Record<string, boolean> = {};
  s.mcpServers.forEach((m) => {
    mcpToggles[m.id] = m.enabled;
  });
  const skillToggles: Record<string, boolean> = {};
  s.skills.forEach((sk) => {
    skillToggles[sk.id] = sk.enabled;
  });

  savePrefs({
    themePreference: s.themePreference,
    leadAi: s.leadAi,
    aionEnabled: s.aionEnabled,
    roleConfigs: s.roleConfigs,
    apiKeys: s.apiKeys,
    generalPrefs: s.generalPrefs,
    plugins: s.plugins.filter((p) => p.isCustom),
    mcpServers: s.mcpServers.filter((m) => m.isCustom),
    skills: s.skills.filter((sk) => sk.isCustom),
    projects: s.projects,
    extensionToggles: {
      plugins: pluginToggles,
      mcp: mcpToggles,
      skills: skillToggles,
    },
  });
}

export const useHaloStore = create<HaloState>((set, get) => ({
  themePreference: initialThemePref,
  resolvedTheme: initialResolved,
  generalPrefs: initialGeneral,
  conversations: [initialConv],
  activeConversationId: initialConv.id,
  nodes: initialConv.nodes,
  edges: initialConv.edges,
  wireMode: 'auto',
  defaultNewWindowTogether: true,
  leadAi: initialLead,
  roleConfigs: initialRoles,
  aionEnabled: persisted.aionEnabled ?? true,
  workspacePath: null,
  workspaceChanges: null,
  loadingChanges: false,
  savingToAion: false,
  projects: persisted.projects ?? [],
  providerStatuses: [],
  scanningProviders: false,
  plugins: persisted.plugins ?? [],
  mcpServers: persisted.mcpServers ?? [],
  skills: persisted.skills ?? [],
  scanningExtensions: false,
  apiKeys: initialKeys,
  settingsOpen: false,
  settingsSection: 'general',
  sidebarOpen: true,
  addAiOpen: false,
  outputExpanded: false,
  outputTab: 'answer',
  focusRequest: null,

  setThemePreference: (pref) => {
    const resolved = resolveTheme(pref);
    applyThemeToDom(resolved);
    set({ themePreference: pref, resolvedTheme: resolved });
    persistState(get());
  },

  syncSystemTheme: () => {
    if (get().themePreference !== 'system') return;
    const resolved = getSystemTheme();
    applyThemeToDom(resolved);
    set({ resolvedTheme: resolved });
  },

  updateGeneralPrefs: (patch) => {
    set((s) => ({
      generalPrefs: { ...s.generalPrefs, ...patch },
    }));
    persistState(get());
  },

  hydrateConversations: async () => {
    const stored = await loadConversationsDb();
    if (!stored || stored.length === 0) {
      return;
    }
    // Reset any stale 'running' state left behind after an abrupt close
    const sanitized: Conversation[] = stored.map((conv) => ({
      ...conv,
      nodes: (Array.isArray(conv.nodes) ? conv.nodes : []).map((node) => {
        if (node && node.type === 'aiCard' && node.data?.status === 'running') {
          return {
            ...node,
            data: { ...node.data, status: 'idle', activeRunId: null },
          };
        }
        return node;
      }),
      edges: Array.isArray(conv.edges) ? conv.edges : [],
    }));
    const first = sanitized[0];
    set({
      conversations: sanitized,
      activeConversationId: first.id,
      nodes: first.nodes,
      edges: first.edges,
      wireMode: first.wireMode === 'manual' ? 'manual' : 'auto',
      workspacePath: first.workspacePath,
      outputExpanded: false,
    });
    if (first.workspacePath) {
      void get().refreshWorkspaceChanges();
    }
  },

  refreshWorkspaceChanges: async () => {
    const ws = get().workspacePath;
    if (!ws) {
      set({ workspaceChanges: null, loadingChanges: false });
      return;
    }
    set({ loadingChanges: true });
    const changes = await getWorkspaceChanges(ws);
    set({ workspaceChanges: changes, loadingChanges: false });
  },

  saveCurrentOutputToAion: async () => {
    const state = get();
    const outNode = state.nodes.find((n) => n.id === 'output' && n.type === 'outputCard');
    if (!outNode || outNode.type !== 'outputCard' || !outNode.data.hasOutput) return;
    const conv = state.conversations.find((c) => c.id === state.activeConversationId);
    const projectName = state.workspacePath
      ? state.workspacePath.split(/[\\/]/).filter(Boolean).pop() ?? '0 - Halo'
      : '0 - Halo';

    set({ savingToAion: true });
    try {
      const result = await saveOutputToAion({
        title: conv?.title && conv.title !== 'New chat' ? conv.title : '0 - Halo Team Output',
        fact: summarizeText(outNode.data.answerMarkdown, 900),
        project: projectName,
        decision: `Generated via 0 - Halo (${state.wireMode === 'auto' ? 'Auto Wire' : 'Manual Wire'}).`,
        nextStep: 'Review the saved output in Aion or continue refining inside 0 - Halo.',
      });
      const ok = result.status === 'created' || result.status === 'updated';
      set((s) => {
        const nextNodes: HaloNode[] = s.nodes.map((node) =>
          node.id === 'output' && node.type === 'outputCard'
            ? {
                ...node,
                data: {
                  ...node.data,
                  savedToAion: ok,
                  aionSaveStatus: result,
                },
              }
            : node
        );
        return {
          savingToAion: false,
          nodes: nextNodes,
          conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
            nodes: nextNodes,
          }),
        };
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      set((s) => ({
        savingToAion: false,
        nodes: s.nodes.map((node) =>
          node.id === 'output' && node.type === 'outputCard'
            ? {
                ...node,
                data: {
                  ...node.data,
                  savedToAion: false,
                  aionSaveStatus: { status: 'error', reason },
                },
              }
            : node
        ),
      }));
    }
  },

  refreshProviders: async () => {
    set({ scanningProviders: true });
    const statuses = await detectProviders();
    set({ providerStatuses: statuses, scanningProviders: false });
  },

  refreshExtensions: async () => {
    set({ scanningExtensions: true });
    const detected = await detectExtensions();
    const state = get();
    const savedToggles = loadPrefs().extensionToggles ?? {};

    const customPlugins = state.plugins.filter((p) => p.isCustom);
    const mergedPlugins: PluginItem[] = [
      ...detected.plugins.map((p) => {
        const existing = state.plugins.find((x) => x.id === p.id);
        return {
          ...p,
          enabled: existing?.enabled ?? savedToggles.plugins?.[p.id] ?? true,
        };
      }),
      ...customPlugins,
    ];

    const customMcp = state.mcpServers.filter((m) => m.isCustom);
    const mergedMcp: McpServerItem[] = [
      ...detected.mcpServers.map((m) => {
        const existing = state.mcpServers.find((x) => x.id === m.id);
        return {
          ...m,
          enabled: existing?.enabled ?? savedToggles.mcp?.[m.id] ?? true,
        };
      }),
      ...customMcp,
    ];

    const customSkills = state.skills.filter((sk) => sk.isCustom);
    const mergedSkills: SkillItem[] = [
      ...detected.skills.map((sk) => {
        const existing = state.skills.find((x) => x.id === sk.id);
        return {
          ...sk,
          enabled: existing?.enabled ?? savedToggles.skills?.[sk.id] ?? false,
        };
      }),
      ...customSkills,
    ];

    set({
      plugins: mergedPlugins,
      mcpServers: mergedMcp,
      skills: mergedSkills,
      scanningExtensions: false,
    });
  },

  togglePlugin: (id) => {
    set((s) => ({
      plugins: s.plugins.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)),
    }));
    persistState(get());
  },

  addCustomPlugin: ({ name, description, path }) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const item: PluginItem = {
      id: `custom:plugin:${Date.now()}`,
      name: cleanName,
      description: description.trim() || 'Custom local plugin',
      source: 'custom',
      path: path.trim() || 'Custom entry',
      enabled: true,
      isCustom: true,
    };
    set((s) => ({ plugins: [item, ...s.plugins] }));
    persistState(get());
  },

  removeCustomPlugin: (id) => {
    set((s) => ({ plugins: s.plugins.filter((p) => !(p.id === id && p.isCustom)) }));
    persistState(get());
  },

  toggleMcpServer: (id) => {
    set((s) => ({
      mcpServers: s.mcpServers.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)),
    }));
    persistState(get());
  },

  addCustomMcp: ({ name, command, transport }) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const item: McpServerItem = {
      id: `custom:mcp:${Date.now()}`,
      name: cleanName,
      source: 'custom',
      transport,
      command: command.trim(),
      status: 'configured',
      enabled: true,
      isCustom: true,
    };
    set((s) => ({ mcpServers: [item, ...s.mcpServers] }));
    persistState(get());
  },

  removeCustomMcp: (id) => {
    set((s) => ({ mcpServers: s.mcpServers.filter((m) => !(m.id === id && m.isCustom)) }));
    persistState(get());
  },

  toggleSkill: (id) => {
    set((s) => ({
      skills: s.skills.map((sk) => (sk.id === id ? { ...sk, enabled: !sk.enabled } : sk)),
    }));
    persistState(get());
  },

  addCustomSkill: ({ name, description, instructions }) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const item: SkillItem = {
      id: `custom:skill:${Date.now()}`,
      name: cleanName,
      description: description.trim() || 'Custom skill instructions',
      source: 'custom',
      instructions: instructions.trim(),
      enabled: true,
      isCustom: true,
    };
    set((s) => ({ skills: [item, ...s.skills] }));
    persistState(get());
  },

  removeCustomSkill: (id) => {
    set((s) => ({ skills: s.skills.filter((sk) => !(sk.id === id && sk.isCustom)) }));
    persistState(get());
  },

  handleStreamEvent: (ev) => {
    set((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((node) => {
        if (node.id !== ev.nodeId || node.type !== 'aiCard') return node;
        const msgs = [...node.data.messages];
        const streamIdx = msgs.findIndex((m) => m.id === `stream-${ev.runId}`);
        if (ev.chunk) {
          if (streamIdx >= 0) {
            msgs[streamIdx] = {
              ...msgs[streamIdx],
              text: msgs[streamIdx].text + ev.chunk,
              streaming: !ev.done,
            };
          } else {
            msgs.push({
              id: `stream-${ev.runId}`,
              role: 'assistant',
              text: ev.chunk,
              timestamp: nowLabel(),
              streaming: !ev.done,
            });
          }
        } else if (ev.done && streamIdx >= 0) {
          msgs[streamIdx] = { ...msgs[streamIdx], streaming: false };
        }
        return {
          ...node,
          data: {
            ...node.data,
            messages: msgs,
          },
        };
      });
      return {
        nodes: nextNodes,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
        }),
      };
    });
  },

  onNodesChange: (changes) => {
    const nextNodes = applyNodeChanges(changes, get().nodes);
    set((s) => ({
      nodes: nextNodes,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        nodes: nextNodes,
      }),
    }));
  },

  onEdgesChange: (changes) => {
    const nextEdges = applyEdgeChanges(changes, get().edges);
    set((s) => ({
      edges: nextEdges,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        edges: nextEdges,
      }),
    }));
  },

  onConnect: (connection) => {
    const srcNode = get().nodes.find((n) => n.id === connection.source);
    const isOutputTarget = connection.target === 'output';
    const srcColor =
      srcNode && srcNode.type === 'aiCard' ? srcNode.data.color : '#94A3B8';

    const nextEdge: HaloEdge = {
      id: `wire-${connection.source}-${connection.target}-${Date.now()}`,
      type: 'wire',
      source: connection.source,
      sourceHandle: connection.sourceHandle ?? 'bottom-out',
      target: connection.target,
      targetHandle: connection.targetHandle ?? 'top-in',
      data: {
        kind: isOutputTarget ? 'output' : 'handoff',
        active: false,
        color: srcColor,
      },
    };

    const nextEdges = addEdge(nextEdge, get().edges);
    // Wiring a Solo window links it to the work automatically
    const nextNodes: HaloNode[] = get().nodes.map((n) => {
      if (
        n.type === 'aiCard' &&
        (n.id === connection.source || n.id === connection.target) &&
        !n.data.connectedToWork
      ) {
        return { ...n, data: { ...n.data, connectedToWork: true } };
      }
      return n;
    });

    set((s) => ({
      nodes: nextNodes,
      edges: nextEdges,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        nodes: nextNodes,
        edges: nextEdges,
      }),
    }));
  },

  removeEdge: (edgeId) => {
    const nextEdges = get().edges.filter((e) => e.id !== edgeId);
    set((s) => ({
      edges: nextEdges,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        edges: nextEdges,
      }),
    }));
  },

  setWireMode: (mode) => {
    // Never destroy standalone windows when switching wire modes
    set((s) => ({
      wireMode: mode,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        wireMode: mode,
      }),
    }));
  },

  setDefaultNewWindowTogether: (together) => set({ defaultNewWindowTogether: together }),

  setLeadAi: (id) => {
    set({ leadAi: id });
    persistState(get());
  },

  setProviderEffort: (id, effort) => {
    set((s) => {
      const current = s.roleConfigs[id];
      if (!current) return s;
      return {
        roleConfigs: {
          ...s.roleConfigs,
          [id]: { ...current, effort },
        },
      };
    });
    persistState(get());
  },

  setProviderModel: (id, model) => {
    set((s) => {
      const current = s.roleConfigs[id];
      if (!current) return s;
      return {
        roleConfigs: {
          ...s.roleConfigs,
          [id]: { ...current, model },
        },
      };
    });
    persistState(get());
  },

  toggleStrength: (id, tag) => {
    set((s) => {
      const current = s.roleConfigs[id];
      if (!current) return s;
      const has = current.strengths.includes(tag);
      const strengths = has
        ? current.strengths.filter((t) => t !== tag)
        : [...current.strengths, tag];
      return {
        roleConfigs: {
          ...s.roleConfigs,
          [id]: { ...current, strengths },
        },
      };
    });
    persistState(get());
  },

  setCustomInstructions: (id, text) => {
    set((s) => {
      const current = s.roleConfigs[id];
      if (!current) return s;
      return {
        roleConfigs: {
          ...s.roleConfigs,
          [id]: { ...current, customInstructions: text },
        },
      };
    });
    persistState(get());
  },

  setProviderEnabled: (id, enabled) => {
    set((s) => {
      const current = s.roleConfigs[id];
      if (!current) return s;
      return {
        roleConfigs: {
          ...s.roleConfigs,
          [id]: { ...current, enabled },
        },
      };
    });
    persistState(get());
  },

  setAionEnabled: (enabled) => {
    set({ aionEnabled: enabled });
    persistState(get());
  },

  setWorkspacePath: (path) => {
    set((s) => {
      const nextProjects =
        path && !s.projects.includes(path) ? [path, ...s.projects] : s.projects;
      return {
        workspacePath: path,
        projects: nextProjects,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          workspacePath: path,
        }),
      };
    });
    persistState(get());
    void get().refreshWorkspaceChanges();
  },

  setApiKey: (key, value) => {
    set((s) => ({
      apiKeys: { ...s.apiKeys, [key]: value },
    }));
    persistState(get());
  },

  setCustomApiKey: (providerId, value) => {
    set((s) => ({
      apiKeys: {
        ...s.apiKeys,
        custom: { ...s.apiKeys.custom, [providerId]: value },
      },
    }));
    persistState(get());
  },

  addCustomAI: (payload) => {
    const slug = payload.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const id = `${slug || 'custom_ai'}_${Date.now().toString(36).slice(-4)}`;

    const config: AIRoleConfig = {
      id,
      name: payload.name.trim(),
      brand: payload.brand,
      color: payload.color,
      enabled: true,
      effort: 'medium',
      connectionKind: payload.connectionKind,
      cliCommand: payload.cliCommand?.trim() || undefined,
      apiProvider: payload.apiProvider,
      apiBaseUrl: payload.apiBaseUrl?.trim() || undefined,
      model: payload.model?.trim() || undefined,
      appUrl: payload.appUrl?.trim() || undefined,
      isCustom: true,
      strengths: payload.strengths,
      customInstructions: '',
    };

    set((s) => ({
      roleConfigs: { ...s.roleConfigs, [id]: config },
      apiKeys: payload.apiKey?.trim()
        ? {
            ...s.apiKeys,
            custom: { ...s.apiKeys.custom, [id]: payload.apiKey.trim() },
          }
        : s.apiKeys,
      addAiOpen: false,
    }));
    persistState(get());
    get().spawnAIWindow(id, { connectedToWork: false, windowRole: 'standalone' });
  },

  removeCustomAI: (id) => {
    const target = get().roleConfigs[id];
    if (!target?.isCustom) return;
    set((s) => {
      const nextRoles = { ...s.roleConfigs };
      delete nextRoles[id];
      const removedIds = new Set(
        s.nodes.filter((n) => n.type === 'aiCard' && n.data.providerId === id).map((n) => n.id)
      );
      const nextNodes = s.nodes.filter((n) => !removedIds.has(n.id));
      const nextEdges = s.edges.filter(
        (e) => !removedIds.has(e.source) && !removedIds.has(e.target)
      );
      const nextLead = s.leadAi === id ? 'claude' : s.leadAi;
      return {
        roleConfigs: nextRoles,
        nodes: nextNodes,
        edges: nextEdges,
        leadAi: nextLead,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          edges: nextEdges,
        }),
      };
    });
    persistState(get());
  },

  setSettingsOpen: (open, section) => {
    set((s) => ({
      settingsOpen: open,
      settingsSection: section ?? s.settingsSection,
    }));
  },

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  setAddAiOpen: (open) => set({ addAiOpen: open }),

  setOutputExpanded: (expanded, tab) => {
    set((s) => ({
      outputExpanded: expanded,
      outputTab: tab ?? s.outputTab,
    }));
  },

  setOutputTab: (tab) => set({ outputTab: tab }),

  markSavedToAion: () => {
    const nextNodes: HaloNode[] = get().nodes.map((node) =>
      node.id === 'output' && node.type === 'outputCard'
        ? { ...node, data: { ...node.data, savedToAion: true } }
        : node
    );
    set({ nodes: nextNodes });
  },

  updateNodeDraft: (nodeId, draft) => {
    const nextNodes: HaloNode[] = get().nodes.map((node) =>
      node.id === nodeId && node.type === 'aiCard'
        ? { ...node, data: { ...node.data, draft } }
        : node
    );
    set({ nodes: nextNodes });
  },

  setNodeEffort: (nodeId, effort) => {
    set((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((node) =>
        node.id === nodeId && node.type === 'aiCard'
          ? { ...node, data: { ...node.data, effort } }
          : node
      );
      return {
        nodes: nextNodes,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
        }),
      };
    });
  },

  setNodeProvider: (nodeId, providerId) => {
    const cfg = get().roleConfigs[providerId];
    if (!cfg) return;
    set((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((node) =>
        node.id === nodeId && node.type === 'aiCard'
          ? {
              ...node,
              data: {
                ...node.data,
                providerId: cfg.id,
                label: cfg.name,
                color: cfg.color,
              },
            }
          : node
      );
      const nextEdges: HaloEdge[] = s.edges.map((e) =>
        e.source === nodeId ? { ...e, data: { kind: e.data?.kind ?? 'handoff', ...e.data, color: cfg.color } } : e
      );
      return {
        nodes: nextNodes,
        edges: nextEdges,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          edges: nextEdges,
        }),
      };
    });
  },

  setNodeConnected: (nodeId, nextConnected) => {
    set((s) => {
      const target = s.nodes.find((n) => n.id === nodeId && n.type === 'aiCard');
      if (!target || target.type !== 'aiCard') return s;
      if (target.data.connectedToWork === nextConnected) return s;

      let nextNodes: HaloNode[];
      let nextEdges: HaloEdge[] = s.edges;

      if (!nextConnected) {
        // Switching to Separate removes all wires touching this window
        nextEdges = s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
        const wasLead = target.data.windowRole === 'lead';
        const fallbackLeadId = wasLead
          ? s.nodes.find(
              (n) => n.type === 'aiCard' && n.id !== nodeId && n.data.connectedToWork
            )?.id ?? null
          : null;

        nextNodes = s.nodes.map((n) => {
          if (n.id === nodeId && n.type === 'aiCard') {
            return {
              ...n,
              data: { ...n.data, connectedToWork: false, windowRole: 'standalone' },
            };
          }
          if (fallbackLeadId && n.id === fallbackLeadId && n.type === 'aiCard') {
            return { ...n, data: { ...n.data, windowRole: 'lead' } };
          }
          return n;
        });
      } else {
        // Switching to Together links into the active Lead (or promotes this window to Lead)
        const otherLead =
          s.nodes.find(
            (n) =>
              n.type === 'aiCard' &&
              n.id !== nodeId &&
              n.data.connectedToWork &&
              n.data.windowRole === 'lead'
          ) ??
          s.nodes.find(
            (n) => n.type === 'aiCard' && n.id !== nodeId && n.data.connectedToWork
          );

        const nextRole: WindowRole = !otherLead
          ? 'lead'
          : target.data.windowRole === 'lead'
            ? 'lead'
            : 'worker';

        nextNodes = s.nodes.map((n) =>
          n.id === nodeId && n.type === 'aiCard'
            ? {
                ...n,
                data: { ...n.data, connectedToWork: true, windowRole: nextRole },
              }
            : n
        );

        if (otherLead && otherLead.type === 'aiCard') {
          const alreadyConnected = nextEdges.some(
            (e) =>
              (e.source === otherLead.id && e.target === nodeId) ||
              (e.source === nodeId && e.target === otherLead.id)
          );
          if (!alreadyConnected) {
            nextEdges = [
              ...nextEdges,
              {
                id: `team-${otherLead.id}-${nodeId}-${Date.now()}`,
                type: 'wire',
                source: otherLead.id,
                sourceHandle: 'right-out',
                target: nodeId,
                targetHandle: 'left-in',
                data: {
                  kind: 'handoff',
                  active: false,
                  color: otherLead.data.color,
                },
              },
            ];
          }
        }

        const hasOutput = s.nodes.some((n) => n.id === 'output');
        const alreadyLinkedOutput = nextEdges.some(
          (e) => e.source === nodeId && e.target === 'output'
        );
        if (hasOutput && !alreadyLinkedOutput) {
          nextEdges = [
            ...nextEdges,
            {
              id: `out-${nodeId}-${Date.now()}`,
              type: 'wire',
              source: nodeId,
              sourceHandle: 'bottom-out',
              target: 'output',
              targetHandle: 'top-in',
              data: { kind: 'output', active: false, color: target.data.color },
            },
          ];
        }
      }

      return {
        nodes: nextNodes,
        edges: nextEdges,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          edges: nextEdges,
        }),
      };
    });
  },

  toggleNodeConnected: (nodeId) => {
    const target = get().nodes.find((n) => n.id === nodeId && n.type === 'aiCard');
    if (!target || target.type !== 'aiCard') return;
    get().setNodeConnected(nodeId, !target.data.connectedToWork);
  },

  spawnAIWindow: (providerId, options = {}) => {
    const state = get();
    const cfg = state.roleConfigs[providerId] ?? Object.values(state.roleConfigs)[0];
    const id = makeWindowId(cfg.id);

    const connected =
      options.connectedToWork ??
      (options.windowRole === 'standalone'
        ? false
        : options.windowRole === 'lead' || options.windowRole === 'worker'
          ? true
          : state.defaultNewWindowTogether);

    const existingLead =
      state.nodes.find(
        (n) => n.type === 'aiCard' && n.data.connectedToWork && n.data.windowRole === 'lead'
      ) ?? state.nodes.find((n) => n.type === 'aiCard' && n.data.connectedToWork);

    const role: WindowRole =
      options.windowRole ?? (!connected ? 'standalone' : existingLead ? 'worker' : 'lead');
    const width = options.width ?? (role === 'worker' && options.spawnedBy ? WORKER_WIN_W : DEFAULT_AI_WIN_W);
    const height = options.height ?? (role === 'worker' && options.spawnedBy ? WORKER_WIN_H : DEFAULT_AI_WIN_H);

    let position = options.position;
    if (!position) {
      if (role === 'worker' && options.spawnedBy) {
        const parent = state.nodes.find((n) => n.id === options.spawnedBy);
        const existingWorkers = state.nodes.filter(
          (n) => n.type === 'aiCard' && n.data.spawnedBy === options.spawnedBy
        );
        const parentX = parent?.position.x ?? 360;
        const parentY = parent?.position.y ?? 70;
        const parentW = parent ? nodeWidth(parent, DEFAULT_AI_WIN_W) : DEFAULT_AI_WIN_W;
        const parentH = parent ? nodeHeight(parent, DEFAULT_AI_WIN_H) : DEFAULT_AI_WIN_H;
        const y = parentY + parentH + 92;
        const x = parentX + parentW / 2 - width / 2 + existingWorkers.length * (width + 44);
        position = { x, y };
      } else {
        const aiNodes = state.nodes.filter((n) => n.type === 'aiCard');
        const stepX = DEFAULT_AI_WIN_W + 72;
        const stepY = DEFAULT_AI_WIN_H + 64;
        const baseX = aiNodes.reduce((acc, n) => Math.min(acc, n.position.x), 360);
        const baseY = aiNodes.reduce((acc, n) => Math.min(acc, n.position.y), 70);

        let x: number;
        let y: number;
        if (aiNodes.length === 0) {
          x = 360;
          y = 70;
        } else if (aiNodes.length < 3) {
          const maxRight = aiNodes.reduce(
            (acc, n) => Math.max(acc, n.position.x + nodeWidth(n, DEFAULT_AI_WIN_W)),
            baseX
          );
          x = maxRight + 72;
          y = baseY;
        } else {
          const col = aiNodes.length % 3;
          const row = Math.floor(aiNodes.length / 3);
          x = baseX + col * stepX;
          y = baseY + row * stepY;
        }

        let guard = 0;
        while (
          guard < 12 &&
          state.nodes.some(
            (n) =>
              Math.abs(n.position.x - x) < DEFAULT_AI_WIN_W - 24 &&
              Math.abs(n.position.y - y) < DEFAULT_AI_WIN_H - 24
          )
        ) {
          x += 48;
          y += 48;
          guard += 1;
        }
        position = { x, y };
      }
    }

    const newNode: HaloNode = {
      id,
      type: 'aiCard',
      position,
      style: { width, height },
      data: {
        providerId: cfg.id,
        label: cfg.name,
        color: cfg.color,
        effort: options.effort ?? cfg.effort,
        connectedToWork: connected,
        windowRole: role,
        spawnedBy: options.spawnedBy ?? null,
        status: 'idle',
        draft: '',
        messages: [],
        pendingHandoffPrompt: null,
        activeRunId: null,
      },
    };

    const nextNodes = [...state.nodes, newNode];
    let nextEdges = state.edges;

    // Automatically wire manually added Together windows to Lead (and Output if open)
    if (connected && role !== 'lead' && !options.skipAutoWire && existingLead && existingLead.type === 'aiCard') {
      nextEdges = [
        ...nextEdges,
        {
          id: `team-${existingLead.id}-${id}-${Date.now()}`,
          type: 'wire',
          source: existingLead.id,
          sourceHandle: 'right-out',
          target: id,
          targetHandle: 'left-in',
          data: {
            kind: 'handoff',
            active: false,
            color: existingLead.data.color,
          },
        },
      ];
      if (state.nodes.some((n) => n.id === 'output')) {
        nextEdges = [
          ...nextEdges,
          {
            id: `out-${id}-${Date.now()}`,
            type: 'wire',
            source: id,
            sourceHandle: 'bottom-out',
            target: 'output',
            targetHandle: 'top-in',
            data: { kind: 'output', active: false, color: cfg.color },
          },
        ];
      }
    }

    const nextAiCount = nextNodes.filter((n) => n.type === 'aiCard').length;
    set((s) => ({
      nodes: nextNodes,
      edges: nextEdges,
      focusRequest: { nodeId: id, fitAll: nextAiCount <= 3, nonce: Date.now() },
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        nodes: nextNodes,
        edges: nextEdges,
        updatedAt: 'Just now',
      }),
    }));

    return id;
  },

  closeWindow: (nodeId) => {
    set((s) => {
      const target = s.nodes.find((n) => n.id === nodeId);
      if (!target) return s;
      const aiCount = s.nodes.filter((n) => n.type === 'aiCard').length;
      if (target.type === 'aiCard' && aiCount <= 1) return s;

      const nextNodes = s.nodes.filter((n) => n.id !== nodeId);
      const nextEdges = s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
      const remainingAi = nextNodes.find((n) => n.type === 'aiCard');
      return {
        nodes: nextNodes,
        edges: nextEdges,
        focusRequest:
          nextNodes.filter((n) => n.type === 'aiCard').length === 1 && remainingAi
            ? { nodeId: remainingAi.id, nonce: Date.now() }
            : s.focusRequest,
        outputExpanded: nodeId === 'output' ? false : s.outputExpanded,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          edges: nextEdges,
        }),
      };
    });
  },

  stopNodeRun: async (nodeId) => {
    const node = get().nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== 'aiCard' || !node.data.activeRunId) return;
    await cancelAiRun(node.data.activeRunId);
  },

  openAppHandoff: async (nodeId) => {
    const state = get();
    const node = state.nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== 'aiCard') return;
    const cfg = state.roleConfigs[node.data.providerId];
    if (!cfg) return;

    const promptText = node.data.pendingHandoffPrompt || node.data.draft.trim();
    if (promptText && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(promptText);
      } catch {
        // clipboard may be blocked
      }
    }
    const url = cfg.appUrl ?? 'https://chatgpt.com';
    try {
      await openExternalTarget(url);
    } catch (err) {
      const errMsg: CardMessage = {
        id: `err-${Date.now()}`,
        role: 'error',
        text: err instanceof Error ? err.message : String(err),
        timestamp: nowLabel(),
      };
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === nodeId && n.type === 'aiCard'
            ? { ...n, data: { ...n.data, messages: [...n.data.messages, errMsg] } }
            : n
        ),
      }));
    }
  },

  submitAppReply: async (nodeId, replyText) => {
    const text = replyText.trim();
    if (!text) return;

    const state = get();
    const node = state.nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== 'aiCard') return;
    const cfg = state.roleConfigs[node.data.providerId];

    const assistantMsg: CardMessage = {
      id: `app-reply-${Date.now()}`,
      role: 'assistant',
      text,
      timestamp: nowLabel(),
    };

    set((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((n) =>
        n.id === nodeId && n.type === 'aiCard'
          ? {
              ...n,
              data: {
                ...n.data,
                status: 'done',
                pendingHandoffPrompt: null,
                messages: [...n.data.messages, assistantMsg],
              },
            }
          : n
      );
      return {
        nodes: nextNodes,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          updatedAt: 'Just now',
        }),
      };
    });

    if (!node.data.connectedToWork) {
      return;
    }

    if (get().wireMode === 'manual') {
      await runDownstreamManualWires(nodeId, text, new Set([nodeId]));
    } else {
      ensureOutputNode([nodeId]);
      writeFinalOutput(cfg?.name ?? node.data.label, cfg?.brand ?? 'custom', text);
    }
  },

  submitNodePrompt: async (nodeId) => {
    const state = get();
    const target = state.nodes.find((n) => n.id === nodeId);
    if (!target || target.type !== 'aiCard') return;
    const text = target.data.draft.trim();
    if (!text) return;

    const cfg = state.roleConfigs[target.data.providerId];
    if (!cfg) return;

    const mode = resolveEffectiveMode(cfg, state.apiKeys);

    const userMsg: CardMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: nowLabel(),
    };
    set((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((n) =>
        n.id === nodeId && n.type === 'aiCard'
          ? {
              ...n,
              data: {
                ...n.data,
                draft: '',
                messages: [...n.data.messages, userMsg],
              },
            }
          : n
      );
      return {
        nodes: nextNodes,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          updatedAt: 'Just now',
        }),
      };
    });

    if (mode === 'app') {
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === nodeId && n.type === 'aiCard'
            ? {
                ...n,
                data: {
                  ...n.data,
                  status: 'waiting_app',
                  pendingHandoffPrompt: text,
                },
              }
            : n
        ),
      }));
      return;
    }

    const isConnected = target.data.connectedToWork;
    const isAutoLead =
      isConnected &&
      state.wireMode === 'auto' &&
      target.data.windowRole === 'lead';

    let effectivePrompt = text;
    if (isAutoLead) {
      // List already-open Together teammates AND other enabled AIs (auto-spawnable)
      const openTogether = state.nodes
        .filter(
          (n): n is Extract<HaloNode, { type: 'aiCard' }> =>
            n.type === 'aiCard' && n.id !== nodeId && n.data.connectedToWork
        )
        .map((n) => {
          const r = state.roleConfigs[n.data.providerId];
          return `- ${n.data.providerId} (${n.data.label}): ${r?.strengths.join(', ') || 'General'} [already open]`;
        });

      const openTogetherProviders = new Set(
        state.nodes
          .filter((n) => n.type === 'aiCard' && n.id !== nodeId && n.data.connectedToWork)
          .map((n) => (n.type === 'aiCard' ? n.data.providerId : ''))
      );

      const autoSpawnable = Object.values(state.roleConfigs)
        .filter((r) => r.enabled && r.id !== cfg.id && !openTogetherProviders.has(r.id))
        .map((r) => `- ${r.id} (${r.name}): ${r.strengths.join(', ') || 'General'} [auto-opens]`);

      const teammates = [...openTogether, ...autoSpawnable];
      if (teammates.length > 0) {
        effectivePrompt =
          `${text}\n\n` +
          `[0 - Halo Auto Wire Team]\n` +
          `Available teammates (0 - Halo reuses open Together windows or auto-opens a new window for any teammate you delegate to):\n${teammates.join('\n')}\n\n` +
          `If this task is simple, answer directly.\n` +
          `If a teammate should handle a subtask, include one or more tags like:\n` +
          `<delegate to="codex">Clear instructions for that teammate</delegate>\n` +
          `If building a UI/web prototype, include one complete runnable \`\`\`html ... \`\`\` block so 0 - Halo Play Preview can run it.`;
      }
    } else if (isConnected) {
      // Share concise recent context ONLY from other Together windows (never Separate windows)
      const sharedLines: string[] = [];
      for (const other of state.nodes) {
        if (other.type !== 'aiCard' || other.id === nodeId || !other.data.connectedToWork) {
          continue;
        }
        const recent = other.data.messages
          .filter((m) => m.role !== 'error' && m.text.trim().length > 0)
          .slice(-2);
        if (recent.length > 0) {
          const snippet = recent
            .map((m) => `${m.role === 'user' ? 'User' : other.data.label}: ${summarizeText(m.text, 240)}`)
            .join('\n');
          sharedLines.push(`[${other.data.label}]\n${snippet}`);
        }
      }
      if (sharedLines.length > 0) {
        effectivePrompt = `[Shared context from Together windows]\n${sharedLines.join('\n\n')}\n\n[Current task]\n${text}`;
      }
    }

    const answer = await executeSingleNode(nodeId, effectivePrompt, text);
    if (answer === null) return;

    // Separate windows stay self-contained and never touch Output or spawn workers
    if (!isConnected) {
      return;
    }

    if (isAutoLead) {
      const delegations = parseDelegations(answer).filter((d) =>
        Boolean(get().roleConfigs[d.to] && d.to !== cfg.id)
      );

      if (delegations.length > 0) {
        const parentNode = get().nodes.find((n) => n.id === nodeId);
        const parentX = parentNode?.position.x ?? 360;
        const parentY = parentNode?.position.y ?? 70;
        const parentW = parentNode ? nodeWidth(parentNode, DEFAULT_AI_WIN_W) : DEFAULT_AI_WIN_W;
        const parentH = parentNode ? nodeHeight(parentNode, DEFAULT_AI_WIN_H) : DEFAULT_AI_WIN_H;

        const usedWorkerIds = new Set<string>([nodeId]);
        const gap = 40;
        const missingCount = delegations.filter(
          (step) =>
            !get().nodes.some(
              (n) =>
                n.type === 'aiCard' &&
                n.data.connectedToWork &&
                n.data.providerId === step.to &&
                !usedWorkerIds.has(n.id)
            )
        ).length;
        const totalRowW = Math.max(0, missingCount) * WORKER_WIN_W + Math.max(0, missingCount - 1) * gap;
        const startX = parentX + parentW / 2 - totalRowW / 2;
        const rowY = parentY + parentH + 92;
        let spawnedIdx = 0;

        const workerIds: string[] = [];
        delegations.forEach((step) => {
          // Reuse an already-open Together window matching this provider before auto-spawning
          const reusable = get().nodes.find(
            (n) =>
              n.type === 'aiCard' &&
              n.data.connectedToWork &&
              n.data.providerId === step.to &&
              !usedWorkerIds.has(n.id)
          );

          let workerId: string;
          if (reusable) {
            workerId = reusable.id;
            usedWorkerIds.add(workerId);
            const hasWire = get().edges.some(
              (e) => e.source === nodeId && e.target === workerId
            );
            if (!hasWire) {
              set((s) => ({
                edges: [
                  ...s.edges,
                  {
                    id: `auto-${nodeId}-${workerId}`,
                    type: 'wire',
                    source: nodeId,
                    sourceHandle: 'right-out',
                    target: workerId,
                    targetHandle: 'left-in',
                    data: {
                      kind: 'handoff',
                      autoGenerated: true,
                      active: false,
                      color: cfg.color,
                    },
                  },
                ],
              }));
            }
          } else {
            workerId = get().spawnAIWindow(step.to, {
              connectedToWork: true,
              windowRole: 'worker',
              spawnedBy: nodeId,
              skipAutoWire: true,
              position: { x: startX + spawnedIdx * (WORKER_WIN_W + gap), y: rowY },
            });
            spawnedIdx += 1;
            usedWorkerIds.add(workerId);

            // Draw curved handoff wire from Lead bottom -> Worker top
            set((s) => ({
              edges: [
                ...s.edges,
                {
                  id: `auto-${nodeId}-${workerId}`,
                  type: 'wire',
                  source: nodeId,
                  sourceHandle: 'bottom-out',
                  target: workerId,
                  targetHandle: 'top-in',
                  data: {
                    kind: 'handoff',
                    autoGenerated: true,
                    active: false,
                    color: cfg.color,
                  },
                },
              ],
            }));
          }

          workerIds.push(workerId);
        });

        ensureOutputNode(workerIds);

        const combinedSections: string[] = [`### ${cfg.name} (Lead)\n\n${answer}`];
        for (let i = 0; i < delegations.length; i += 1) {
          const step = delegations[i];
          const workerId = workerIds[i];
          const targetCfg = get().roleConfigs[step.to];
          setWireActive(nodeId, workerId, true);
          appendTrace({
            id: `tr-${Date.now()}-${workerId}`,
            from: cfg.name,
            fromBrand: cfg.brand,
            to: targetCfg?.name ?? step.to,
            toBrand: targetCfg?.brand ?? 'custom',
            summary: summarizeText(step.prompt, 90),
            timestamp: nowLabel(),
          });
          const subReply = await executeSingleNode(
            workerId,
            `Task delegated by ${cfg.name}:\n${step.prompt}\n\nOriginal request:\n${text}`,
            step.prompt
          );
          setWireActive(nodeId, workerId, false);
          if (subReply) {
            combinedSections.push(`### ${targetCfg?.name ?? step.to}\n\n${subReply}`);
          }
        }

        const merged = combinedSections.join('\n\n---\n\n');
        writeFinalOutput(cfg.name, cfg.brand, merged);
        return;
      }
    }

    if (get().wireMode === 'manual') {
      await runDownstreamManualWires(nodeId, answer, new Set([nodeId]));
    } else {
      ensureOutputNode([nodeId]);
      writeFinalOutput(cfg.name, cfg.brand, answer);
    }
  },

  requestFocusNode: (nodeId) => {
    set({ focusRequest: { nodeId, nonce: Date.now() } });
  },

  newConversation: (workspacePath) => {
    const ws = workspacePath === undefined ? get().workspacePath : workspacePath;
    const conv = createConversation(
      `conv-${Date.now()}`,
      'New chat',
      get().wireMode,
      get().leadAi,
      get().roleConfigs,
      ws,
      false
    );
    void saveConversationDb(conv);
    set((s) => ({
      conversations: [conv, ...s.conversations],
      activeConversationId: conv.id,
      nodes: conv.nodes,
      edges: conv.edges,
      workspacePath: conv.workspacePath,
      outputExpanded: false,
    }));
  },

  addProjectFolder: (path) => {
    const clean = path.trim();
    if (!clean) return;
    set((s) => ({
      projects: s.projects.includes(clean) ? s.projects : [clean, ...s.projects],
      workspacePath: clean,
    }));
    persistState(get());
  },

  openCanvasDirect: () => {
    set((s) => ({
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        hasStarted: true,
      }),
    }));
  },

  showHomeOverlay: () => {
    set((s) => ({
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        hasStarted: false,
      }),
    }));
  },

  startConversationWithPrompt: async (prompt, targetAiId) => {
    const clean = prompt.trim();
    if (!clean) return;

    const state = get();
    const chosenId = targetAiId && state.roleConfigs[targetAiId] ? targetAiId : state.leadAi;
    const chosenCfg = state.roleConfigs[chosenId] ?? Object.values(state.roleConfigs)[0];

    let leadNode = state.nodes.find((n) => n.type === 'aiCard' && n.data.windowRole === 'lead');
    let leadNodeId: string;
    if (!leadNode) {
      leadNodeId = state.spawnAIWindow(chosenCfg.id, {
        connectedToWork: true,
        windowRole: 'lead',
        position: { x: 360, y: 70 },
      });
    } else {
      leadNodeId = leadNode.id;
    }

    const title = clean.length > 38 ? `${clean.slice(0, 38)}…` : clean;
    set((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((node) =>
        node.id === leadNodeId && node.type === 'aiCard'
          ? {
              ...node,
              data: {
                ...node.data,
                providerId: chosenCfg.id,
                label: chosenCfg.name,
                color: chosenCfg.color,
                effort: chosenCfg.effort,
                connectedToWork: true,
                windowRole: 'lead',
                draft: clean,
              },
            }
          : node
      );
      return {
        nodes: nextNodes,
        focusRequest: { nodeId: leadNodeId, nonce: Date.now() },
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          title,
          hasStarted: true,
          updatedAt: 'Just now',
          nodes: nextNodes,
        }),
      };
    });

    await get().submitNodePrompt(leadNodeId);
  },

  switchConversation: (id) => {
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    set({
      activeConversationId: target.id,
      nodes: target.nodes,
      edges: target.edges,
      wireMode: target.wireMode,
      workspacePath: target.workspacePath,
      outputExpanded: false,
    });
  },

  renameConversation: (id, title) => {
    const clean = title.trim();
    if (!clean) return;
    set((s) => {
      const updated = s.conversations.map((c) =>
        c.id === id ? { ...c, title: clean, updatedAt: 'Just now' } : c
      );
      const target = updated.find((c) => c.id === id);
      if (target) {
        void saveConversationDb(target);
      }
      return { conversations: updated };
    });
  },

  deleteConversation: (id) => {
    const { conversations, activeConversationId } = get();
    if (conversations.length <= 1) return;
    void deleteConversationDb(id);
    const remaining = conversations.filter((c) => c.id !== id);
    const nextActive =
      activeConversationId === id
        ? remaining[0]
        : remaining.find((c) => c.id === activeConversationId)!;
    set({
      conversations: remaining,
      activeConversationId: nextActive.id,
      nodes: nextActive.nodes,
      edges: nextActive.edges,
      wireMode: nextActive.wireMode,
      workspacePath: nextActive.workspacePath,
    });
  },
}));

// ---- Helper orchestration functions ----

function buildSystemPromptForNode(cfg: AIRoleConfig): string | undefined {
  const state = useHaloStore.getState();
  const parts: string[] = [];

  if (cfg.customInstructions.trim()) {
    parts.push(cfg.customInstructions.trim());
  }
  if (state.generalPrefs.replyStyle === 'concise') {
    parts.push('Keep your answer short, simple, and straight to the point.');
  } else if (state.generalPrefs.replyStyle === 'detailed') {
    parts.push('Provide thorough explanations and examples.');
  }

  const enabledSkills = state.skills.filter((sk) => sk.enabled);
  if (enabledSkills.length > 0) {
    const lines = enabledSkills.map((sk) =>
      sk.instructions?.trim()
        ? `- ${sk.name}: ${sk.instructions.trim()}`
        : `- ${sk.name}: ${sk.description}`
    );
    parts.push(`Active skills:\n${lines.join('\n')}`);
  }

  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

function ensureOutputNode(sourceNodeIds: string[]) {
  useHaloStore.setState((s) => {
    let nextNodes = [...s.nodes];
    let nextEdges = [...s.edges];

    const existingOutput = nextNodes.find((n) => n.id === 'output');
    if (!existingOutput) {
      const relevant = nextNodes.filter((n) => sourceNodeIds.includes(n.id));
      const pool = relevant.length > 0 ? relevant : nextNodes.filter((n) => n.type === 'aiCard');
      const minX = pool.reduce((acc, n) => Math.min(acc, n.position.x), 360);
      const maxRight = pool.reduce(
        (acc, n) => Math.max(acc, n.position.x + nodeWidth(n, DEFAULT_AI_WIN_W)),
        360 + DEFAULT_AI_WIN_W
      );
      const maxBottom = pool.reduce(
        (acc, n) => Math.max(acc, n.position.y + nodeHeight(n, DEFAULT_AI_WIN_H)),
        70 + DEFAULT_AI_WIN_H
      );
      const outX = minX + (maxRight - minX) / 2 - OUTPUT_WIN_W / 2;
      const outY = maxBottom + 96;

      nextNodes.push({
        id: 'output',
        type: 'outputCard',
        position: { x: outX, y: outY },
        style: { width: OUTPUT_WIN_W, height: OUTPUT_WIN_H },
        data: createEmptyOutputData(),
      });
    }

    for (const srcId of sourceNodeIds) {
      const alreadyWired = nextEdges.some((e) => e.source === srcId && e.target === 'output');
      if (!alreadyWired) {
        const src = nextNodes.find((n) => n.id === srcId && n.type === 'aiCard');
        nextEdges.push({
          id: `out-${srcId}`,
          type: 'wire',
          source: srcId,
          sourceHandle: 'bottom-out',
          target: 'output',
          targetHandle: 'top-in',
          data: {
            kind: 'output',
            autoGenerated: true,
            active: false,
            color: src && src.type === 'aiCard' ? src.data.color : '#94A3B8',
          },
        });
      }
    }

    return {
      nodes: nextNodes,
      edges: nextEdges,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        nodes: nextNodes,
        edges: nextEdges,
      }),
    };
  });
}

function setWireActive(source: string, target: string, active: boolean) {
  useHaloStore.setState((s) => ({
    edges: s.edges.map((e) =>
      e.source === source && e.target === target
        ? { ...e, data: { kind: e.data?.kind ?? 'handoff', ...e.data, active } }
        : e
    ),
  }));
}

function appendTrace(entry: TraceEntry) {
  useHaloStore.setState((s) => ({
    nodes: s.nodes.map((n) =>
      n.id === 'output' && n.type === 'outputCard'
        ? { ...n, data: { ...n.data, trace: [...n.data.trace, entry] } }
        : n
    ),
  }));
}

function writeFinalOutput(fromName: string, fromBrand: BrandIcon, markdown: string) {
  const preview = extractPreviewHtml(markdown);
  useHaloStore.setState((s) => {
    const nextNodes: HaloNode[] = s.nodes.map((n) => {
      if (n.id !== 'output' || n.type !== 'outputCard') return n;
      return {
        ...n,
        data: {
          ...n.data,
          hasOutput: true,
          savedToAion: false,
          summary: summarizeText(markdown, 180),
          answerMarkdown: markdown,
          previewHtml: preview || n.data.previewHtml,
          trace: [
            ...n.data.trace,
            {
              id: `tr-out-${Date.now()}`,
              from: fromName,
              fromBrand,
              to: 'Output',
              summary: summarizeText(markdown, 90),
              timestamp: nowLabel(),
            },
          ],
        },
      };
    });
    return {
      nodes: nextNodes,
      conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
        nodes: nextNodes,
        updatedAt: 'Just now',
      }),
    };
  });
}

async function executeSingleNode(
  nodeId: string,
  prompt: string,
  traceSummary: string
): Promise<string | null> {
  const state = useHaloStore.getState();
  const node = state.nodes.find((n) => n.id === nodeId);
  if (!node || node.type !== 'aiCard') return null;
  const cfg = state.roleConfigs[node.data.providerId];
  if (!cfg) return null;

  const mode = resolveEffectiveMode(cfg, state.apiKeys);
  if (mode === 'app') {
    useHaloStore.setState((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === nodeId && n.type === 'aiCard'
          ? {
              ...n,
              data: {
                ...n.data,
                status: 'waiting_app',
                pendingHandoffPrompt: prompt,
              },
            }
          : n
      ),
    }));
    return null;
  }

  const runId = `run-${nodeId}-${Date.now()}`;
  const isConnected = node.data.connectedToWork;
  if (isConnected) {
    setWireActive(nodeId, 'output', true);
  }

  useHaloStore.setState((s) => ({
    nodes: s.nodes.map((n) =>
      n.id === nodeId && n.type === 'aiCard'
        ? {
            ...n,
            data: {
              ...n.data,
              status: 'running',
              activeRunId: runId,
              pendingHandoffPrompt: null,
            },
          }
        : n
    ),
  }));

  try {
    let extraAionContext = '';
    if (state.aionEnabled && traceSummary.trim().length > 0) {
      const aionRes = await queryAionMemory(traceSummary, 3);
      if (aionRes.excerpts.length > 0) {
        extraAionContext = formatAionContextBlock(aionRes.excerpts);
        appendTrace({
          id: `tr-aion-${Date.now()}`,
          from: 'Aion Memory',
          fromBrand: 'aion',
          to: cfg.name,
          toBrand: cfg.brand,
          summary: `Shared ${aionRes.excerpts.length} note excerpt(s)`,
          timestamp: nowLabel(),
        });
      }
    }

    const baseSystem = buildSystemPromptForNode(cfg);
    const finalSystem = [baseSystem, extraAionContext].filter(Boolean).join('\n\n') || undefined;

    const result = await runAiPrompt({
      runId,
      nodeId,
      providerId: cfg.id,
      mode,
      cliCommand: cfg.cliCommand,
      prompt,
      systemPrompt: finalSystem,
      workspacePath: state.workspacePath ?? undefined,
      apiProvider: cfg.apiProvider,
      apiKey: resolveApiKey(cfg, state.apiKeys) || undefined,
      apiBaseUrl: cfg.apiBaseUrl,
      model: cfg.model,
      effort: node.data.effort,
      safeFolderEdits: state.generalPrefs.safeFolderEdits,
    });

    const finalText = result.text.trim();
    useHaloStore.setState((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((n) => {
        if (n.id !== nodeId || n.type !== 'aiCard') return n;
        const msgs = [...n.data.messages];
        const streamIdx = msgs.findIndex((m) => m.id === `stream-${runId}`);
        if (streamIdx >= 0) {
          msgs[streamIdx] = {
            ...msgs[streamIdx],
            text: finalText || msgs[streamIdx].text,
            streaming: false,
          };
        } else if (finalText) {
          msgs.push({
            id: `stream-${runId}`,
            role: 'assistant',
            text: finalText,
            timestamp: nowLabel(),
          });
        }
        return {
          ...n,
          data: {
            ...n.data,
            status: 'done',
            activeRunId: null,
            messages: msgs,
          },
        };
      });
      return {
        nodes: nextNodes,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
        }),
      };
    });

    if (isConnected) {
      setWireActive(nodeId, 'output', false);
      if (state.workspacePath) {
        void useHaloStore.getState().refreshWorkspaceChanges();
      }
    }
    if (!finalText && isConnected) {
      appendTrace({
        id: `tr-empty-${Date.now()}`,
        from: cfg.name,
        fromBrand: cfg.brand,
        to: 'Output',
        summary: `Completed (${traceSummary.slice(0, 50)}) with empty output`,
        timestamp: nowLabel(),
      });
    }
    return finalText;
  } catch (err) {
    const errText = err instanceof Error ? err.message : String(err);
    if (isConnected) {
      setWireActive(nodeId, 'output', false);
    }
    useHaloStore.setState((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((n) => {
        if (n.id !== nodeId || n.type !== 'aiCard') return n;
        return {
          ...n,
          data: {
            ...n.data,
            status: 'error',
            activeRunId: null,
            messages: [
              ...n.data.messages,
              {
                id: `err-${Date.now()}`,
                role: 'error',
                text: errText,
                timestamp: nowLabel(),
              },
            ],
          },
        };
      });
      return {
        nodes: nextNodes,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
        }),
      };
    });
    return null;
  }
}

async function runDownstreamManualWires(
  sourceId: string,
  upstreamText: string,
  visited: Set<string>
): Promise<void> {
  const state = useHaloStore.getState();
  const sourceNode = state.nodes.find((n) => n.id === sourceId && n.type === 'aiCard');
  const sourceCfg =
    sourceNode && sourceNode.type === 'aiCard'
      ? state.roleConfigs[sourceNode.data.providerId]
      : undefined;

  const outgoing = state.edges.filter(
    (e) => e.source === sourceId && e.data?.kind === 'handoff' && !visited.has(e.target)
  );
  const connectsToOutput = state.edges.some(
    (e) => e.source === sourceId && e.target === 'output'
  );

  if (connectsToOutput || outgoing.length === 0) {
    ensureOutputNode([sourceId]);
    writeFinalOutput(sourceCfg?.name ?? sourceId, sourceCfg?.brand ?? 'custom', upstreamText);
  }

  for (const edge of outgoing) {
    const nextId = edge.target;
    visited.add(nextId);
    const nextNode = useHaloStore.getState().nodes.find((n) => n.id === nextId && n.type === 'aiCard');
    const nextCfg =
      nextNode && nextNode.type === 'aiCard'
        ? useHaloStore.getState().roleConfigs[nextNode.data.providerId]
        : undefined;
    setWireActive(sourceId, nextId, true);
    appendTrace({
      id: `tr-${Date.now()}-${nextId}`,
      from: sourceCfg?.name ?? sourceId,
      fromBrand: sourceCfg?.brand ?? 'custom',
      to: nextCfg?.name ?? nextId,
      toBrand: nextCfg?.brand ?? 'custom',
      summary: summarizeText(upstreamText, 90),
      timestamp: nowLabel(),
    });
    const nextReply = await executeSingleNode(
      nextId,
      `Previous output from ${sourceCfg?.name ?? sourceId}:\n\n${upstreamText}\n\nBuild on, review, or improve this result.`,
      upstreamText
    );
    setWireActive(sourceId, nextId, false);
    if (nextReply) {
      await runDownstreamManualWires(nextId, nextReply, visited);
    }
  }
}
