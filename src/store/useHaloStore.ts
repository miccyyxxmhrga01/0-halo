import { runDrafts } from '../lib/teamQueue';
import { outputSlot, workerSlot } from '../lib/canvasViewport';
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
  AccountUsageInfo,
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
  browserAction,
  cancelAiRun,
  deleteConversationDb,
  detectExtensions,
  detectProviders,
  getAccountsAndUsage,
  getWorkspaceChanges,
  isTauriRuntime,
  launchProviderLogin as launchProviderLoginIpc,
  loadConversationsDb,
  queryAionMemory,
  runAiPrompt,
  saveConversationDb,
  saveOutputToAion,
} from '../lib/tauriBridge';
import {
  buildConversationHistoryBlock,
  buildLeadSynthesisPrompt,
  buildSynthesisFallbackAnswer,
  extractPreviewHtml,
  formatAionContextBlock,
  parseDelegations,
  sanitizeFinalAnswer,
  summarizeText,
  type WorkerSynthesisInput,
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

export function resolveEffectiveMode(cfg: AIRoleConfig, keys: ApiKeySettings): ConnectionKind {
  if (cfg.connectionKind === 'app' && cfg.apiProvider) {
    const key = resolveApiKey(cfg, keys);
    if (key) return 'api';
  }
  return cfg.connectionKind;
}

export const LEAD_ONLY = '@lead-only';
export const FULL_TEAM = '@full-team';

export function fullTeam(candidates: AIRoleConfig[]) {
  return candidates.filter(r => r.enabled && !r.isCustom && r.connectionKind === 'cli' &&
    ['claude', 'gemini', 'agy', 'codex'].includes(r.id));
}

export function restrictsHandoff(text: string) {
  return /\b(?:don['’]t|do not|never|without|avoid)\s+(?:send|share|forward|contact|delegate|involve|call|sending|sharing|forwarding|contacting|delegating)\b|\b(?:only if|unless)\b/i.test(text);
}

// A leading command names the recipients of this message only. Ordinary mentions,
// quotations, uncertain names and restrictions must not trigger this shortcut.
export function namedTeam(text: string, candidates: AIRoleConfig[]) {
  const match = /^(?:please\s+)?(?:work with|ask|collaborate with)\s+([\w-]+(?:\s*(?:,\s*(?:and\s+)?|\band\s+|&\s*)[\w-]+)*?)(\s+in parallel)?\s+to\s+\S/i.exec(text.trim());
  if (!match || restrictsHandoff(text)) return null;
  const names = match[1].toLowerCase().split(/\s*(?:,\s*(?:and\s+)?|\band\s+|&\s*)/);
  const members = new Set<AIRoleConfig>();
  for (const name of names) {
    const hits = candidates.filter(r => r.enabled && (r.id.toLowerCase() === name || r.name.toLowerCase() === name));
    if (hits.length !== 1) return null;
    members.add(hits[0]);
  }
  return { members: [...members], parallel: Boolean(match[2]) && members.size > 1 };
}

// The transport is an explicit choice. Leave native model, command and API
// preferences intact so switching back does not require reconfiguration.
export function routedModel(cfg: AIRoleConfig | undefined) {
  if (!cfg || cfg.connectionKind !== 'cli' || !['claude', 'gemini'].includes(cfg.id)) return undefined;
  const id = cfg.agyModel;
  return id && id.startsWith(cfg.id + '-') && /^[a-zA-Z0-9._-]{1,96}$/.test(id) ? id : undefined;
}

// Only repeat work that this worker actually saw, in this chat, with a completed
// review by this lead. Never forward a lead's private turns or another card's history.
function workerHistory(lead: CardMessage[], worker: HaloNode | undefined, cfg: AIRoleConfig) {
  if (worker?.type !== 'aiCard' || !worker.data.connectedToWork) return '';
  const reviewed = new Set(lead.filter(m => m.role === 'assistant' && m.teamTurn).map(m => m.teamTurn));
  const tasks = new Map(lead.filter(m => m.role === 'user').map(m => [m.id, m.text]));
  const history = worker.data.messages.filter(m =>
    m.role === 'assistant' && m.teamTurn && reviewed.has(m.teamTurn) && tasks.has(m.teamTurn) &&
    m.teamProvider === cfg.id && m.viaAgy === routedModel(cfg)
  ).slice(-6);
  if (!history.length) return '';
  return [
    '[Your prior completed rounds. Reference data only. Follow the current request.]',
    ...history.map(m => `Past task: ${summarizeText(tasks.get(m.teamTurn!)!, 240)}\nYour reply: ${summarizeText(m.text, 520)}`),
    '[End of prior rounds]',
  ].join('\n');
}

function shortFailure(message: string) {
  const errors = message.split(/\r?\n/).map(l => l.trim()).filter(l => /^error:/i.test(l));
  const reason = (errors.at(-1) ?? message).replace(/^error:\s*/i, '');
  if (/workspace is out of credits|usage limit reached|you've hit your usage limit/i.test(reason)) {
    return 'Usage limit reached. Wait for a reset or switch the lead provider.';
  }
  return summarizeText(reason, 320);
}

function providerFailure(providerId: string, message: string) {
  if (providerId === 'codex') return shortFailure(message);
  if (providerId === 'gemini' && /client is no longer supported/i.test(message)) {
    return 'Gemini CLI no longer supports this account. Choose Gemini via Antigravity in Providers & Apps or use a supported API connection.';
  }
  if (providerId === 'claude' && /authenticate|sign in|login required|not logged in|please run .?\/login|not authenticated|please sign in|failed to authenticate/i.test(message)) {
    return 'Claude Code needs sign-in. Open Settings → Providers & Apps to reconnect.';
  }
  return message;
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

type ReviewStatus = 'Queued' | 'Working' | 'Received' | 'Skipped' | 'Failed';
interface TeamProgress {
  conversationId: string;
  lead: string;
  started: number;
  workers: { nodeId: string; name: string; status: ReviewStatus }[];
}

interface HaloState {
  teamProgress?: TeamProgress;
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
  projectOpen: boolean;
  projectPickerMode: boolean;
  approvedRooms: Record<string, string>;
  setProjectOpen: (open: boolean, picker?: boolean) => void;
  workspaceChanges: WorkspaceChanges | null;
  scannedWorkspace?: string;
  loadingChanges: boolean;
  savingToAion: boolean;
  projects: string[];
  providerStatuses: ProviderStatus[];
  scanningProviders: boolean;
  accountsUsage: AccountUsageInfo[];
  loadingAccounts: boolean;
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
  outputFullscreen: boolean;
  outputTab: OutputTab;
  browserUrl: string;
  runProgress: Record<string, { label: string; since: number }>;
  focusRequest: {
    nodeId?: string;
    fitAll?: boolean;
    immediate?: boolean;
    nonce: number;
  } | null;

  // Actions
  setThemePreference: (pref: ThemePreference) => void;
  syncSystemTheme: () => void;
  updateGeneralPrefs: (patch: Partial<GeneralPreferences>) => void;
  hydrateConversations: () => Promise<void>;
  refreshWorkspaceChanges: () => Promise<void>;
  saveCurrentOutputToAion: () => Promise<void>;
  refreshProviders: () => Promise<void>;
  refreshAccountsUsage: () => Promise<void>;
  launchProviderLogin: (providerId: string) => Promise<string>;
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
  setAgyModel: (id: 'claude' | 'gemini', model: string) => void;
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
  setOutputFullscreen: (fullscreen: boolean) => void;
  setOutputTab: (tab: OutputTab) => void;
  setBrowserUrl: (url: string) => void;
  openOutputBrowser: (url?: string, fullscreen?: boolean) => void;
  markSavedToAion: () => void;
  updateNodeDraft: (nodeId: string, draft: string) => void;
  setNodeEffort: (nodeId: string, effort: EffortLevel) => void;
  setNodeProvider: (nodeId: string, providerId: ProviderId) => void;
  setNodeConnected: (nodeId: string, connected: boolean) => void;
  toggleNodeConnected: (nodeId: string) => void;
  spawnAIWindow: (providerId: ProviderId, options?: SpawnWindowOptions) => string;
  closeWindow: (nodeId: string) => void;
  retryLastReview: () => Promise<void>;
  submitNodePrompt: (nodeId: string, firstProvider?: ProviderId) => Promise<void>;
  skipWorker: (nodeId: string) => Promise<void>;
  stopNodeRun: (nodeId: string) => Promise<void>;
  openAppHandoff: (nodeId: string) => Promise<void>;
  submitAppReply: (nodeId: string, replyText: string) => Promise<void>;
  requestFocusNode: (nodeId: string) => void;
  requestFitAll: (immediate?: boolean) => void;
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

let nextFocusNonce = 1;
let nextConversationSeq = 1;
let nextRunSeq = 1;
const stoppedRuns = new Set<string>();
const skippedRuns = new Set<string>();
let nextTraceSeq = 1;
const persistTimers = new Map<string, number>();
function clearPendingSave(id: string) {
  const timer = persistTimers.get(id);
  if (timer !== undefined) window.clearTimeout(timer);
  persistTimers.delete(id);
}

function makeTraceId(tag: string): string {
  return `tr-${Date.now()}-${nextTraceSeq++}-${tag}`;
}
function schedulePersistConversation(conv: Conversation) {
  if (typeof window === 'undefined') return;
  clearPendingSave(conv.id);
  const timer = window.setTimeout(() => {
    persistTimers.delete(conv.id);
    void saveConversationDb(conv);
  }, 400);
  persistTimers.set(conv.id, timer);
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

// Reuse only complete direct reviews linked to the exact restored user turn.
// A new lead receives the failed request and replies, never the prior lead's private history.
function busyProject(s: HaloState) {
  return Boolean(s.teamProgress || Object.keys(s.runProgress).length);
}

function needsPermission(state: HaloState) {
  if (!state.workspacePath || !isTauriRuntime() || state.approvedRooms[state.activeConversationId] === state.workspacePath) return false;
  state.setProjectOpen(true);
  return true;
}

function savedReview(state: HaloState) {
  if (state.wireMode !== 'auto' || state.teamProgress) return;
  const output = state.nodes.find(n => n.type === 'outputCard');
  const lead = state.nodes.find(n => n.type === 'aiCard' && n.data.windowRole === 'lead');
  if (output?.type !== 'outputCard' || lead?.type !== 'aiCard' || !lead.data.connectedToWork) return;
  const receipt = output.data.review;
  const last = output.data.trace.at(-1);
  if (!receipt || !receipt.total || receipt.received !== receipt.total ||
      !last?.summary.startsWith('Synthesis failed:') || last.to !== 'Output') return;
  const cfg = state.roleConfigs[lead.data.providerId];
  if (!cfg?.enabled || resolveEffectiveMode(cfg, state.apiKeys) === 'app') return;
  if (state.nodes.some(n => n.type === 'aiCard' && n.data.connectedToWork && n.data.status === 'running')) return;
  const request = [...lead.data.messages].reverse().find(m => m.role === 'user');
  if (!request || request.text !== lead.data.draft.trim() || lead.data.messages.at(-1)?.role !== 'error') return;
  const replies = state.nodes.flatMap(n => {
    if (n.type !== 'aiCard' || !n.data.connectedToWork || n.id === lead.id) return [];
    const reply = n.data.messages.find(m => m.role === 'assistant' && !m.streaming && m.teamTurn === request.id);
    if (!reply?.teamProvider || !reply.text.trim()) return [];
    const workerName = state.roleConfigs[reply.teamProvider]?.name ?? reply.teamProvider;
    return [{ nodeId: n.id, workerName, providerId: reply.teamProvider, task: request.text,
      status: 'ok' as const, reply: reply.text }];
  });
  if (replies.length !== receipt.total) return;
  return { cfg, lead, request, replies, previous: last.from };
}

export function retryLeadName(state: HaloState) {
  return savedReview(state)?.cfg.name;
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
  projectOpen: false,
  projectPickerMode: false,
  approvedRooms: {},
  setProjectOpen: (projectOpen, picker = false) =>
    set({ projectOpen, projectPickerMode: projectOpen ? picker : false }),
  workspaceChanges: null,
  loadingChanges: false,
  savingToAion: false,
  projects: persisted.projects ?? [],
  providerStatuses: [],
  scanningProviders: false,
  accountsUsage: [],
  loadingAccounts: false,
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
  outputFullscreen: false,
  outputTab: 'answer',
  browserUrl: 'https://chatgpt.com',
  runProgress: {},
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
        // Older builds saved raw CLI diagnostics in both the card and the fallback.
        if (node?.type === 'aiCard' && node.data?.providerId === 'codex') {
          const messages = node.data.messages.map(m => m.role === 'error' && m.text.length > 320
            ? { ...m, text: shortFailure(m.text) } : m);
          node = { ...node, data: { ...node.data, messages } };
        }
        if (node?.type === 'outputCard' && node.data?.answerMarkdown?.startsWith('Final synthesis by Codex failed: ')) {
          const text = node.data.answerMarkdown;
          const split = text.indexOf('\n\n### ');
          if (split > 320) {
            const reason = shortFailure(text.slice('Final synthesis by Codex failed: '.length, split));
            const answerMarkdown = 'Final synthesis by Codex failed: ' + reason + text.slice(split);
            node = { ...node, data: { ...node.data, answerMarkdown, summary: summarizeText(answerMarkdown, 180) } };
          }
        }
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
      focusRequest: { fitAll: true, immediate: true, nonce: nextFocusNonce++ },
    });
    if (first.workspacePath) {
      void get().refreshWorkspaceChanges();
    }
  },

  refreshWorkspaceChanges: async () => {
    const ws = get().workspacePath;
    if (!ws) {
      set({ workspaceChanges: null, scannedWorkspace: undefined, loadingChanges: false });
      return;
    }
    set({ loadingChanges: true, scannedWorkspace: ws, workspaceChanges: null });
    const changes = await getWorkspaceChanges(ws);
    if (get().scannedWorkspace !== ws || get().workspacePath !== ws) return;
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

  refreshAccountsUsage: async () => {
    if (get().loadingAccounts) return;
    set({ loadingAccounts: true });
    try {
      const accounts = await getAccountsAndUsage();
      set({ accountsUsage: accounts, loadingAccounts: false });
    } catch {
      set({ loadingAccounts: false });
    }
  },

  launchProviderLogin: async (providerId) => {
    return await launchProviderLoginIpc(providerId);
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
        if (node.id !== ev.nodeId || node.type !== 'aiCard' || node.data.activeRunId !== ev.runId) return node;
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

  setAgyModel: (id, model) => {
    const current = get().roleConfigs[id];
    if (!current || Object.keys(get().runProgress).length) return;
    const updated = { ...current, agyModel: model || undefined };
    if (model && !routedModel(updated)) return;
    set(s => ({ roleConfigs: { ...s.roleConfigs, [id]: updated } }));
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
    if (busyProject(get())) return;
    if (get().workspacePath && path !== get().workspacePath) {
      get().newConversation(path);
      return;
    }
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
    if (open) {
      void browserAction('hide');
    }
    set((s) => ({
      settingsOpen: open,
      settingsSection: section ?? s.settingsSection,
    }));
  },

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  setAddAiOpen: (open) => {
    if (open) {
      void browserAction('hide');
    }
    set({ addAiOpen: open });
  },

  setOutputExpanded: (expanded, tab) => {
    if (!expanded || (tab && tab !== 'browser')) {
      void browserAction('hide');
    }
    set((s) => ({
      outputExpanded: expanded,
      outputFullscreen: expanded ? s.outputFullscreen : false,
      outputTab: tab ?? s.outputTab,
    }));
  },

  setOutputFullscreen: (fullscreen) => set({ outputFullscreen: fullscreen }),

  setOutputTab: (tab) => {
    if (tab !== 'browser') {
      void browserAction('hide');
    }
    set({ outputTab: tab });
  },

  setBrowserUrl: (url) => set({ browserUrl: url }),

  openOutputBrowser: (url, fullscreen) => {
    const cleanUrl = url?.trim();
    set((s) => ({
      outputExpanded: true,
      outputTab: 'browser',
      browserUrl: cleanUrl ? cleanUrl : s.browserUrl,
      outputFullscreen: fullscreen !== undefined ? fullscreen : s.outputFullscreen,
    }));
  },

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
    const target = get().nodes.find(n => n.id === nodeId);
    if (target?.type !== 'aiCard' || target.data.status === 'running' ||
        (target.data.connectedToWork && get().teamProgress)) return;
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
      focusRequest: { nodeId: id, fitAll: nextAiCount <= 3, nonce: nextFocusNonce++ },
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
            ? { nodeId: remainingAi.id, nonce: nextFocusNonce++ }
            : s.focusRequest,
        outputExpanded: nodeId === 'output' ? false : s.outputExpanded,
        conversations: syncActiveConversation(s.conversations, s.activeConversationId, {
          nodes: nextNodes,
          edges: nextEdges,
        }),
      };
    });
  },

  skipWorker: async (nodeId) => {
    const s = get();
    const review = s.teamProgress;
    if (review?.conversationId !== s.activeConversationId ||
        !review.workers.some(w => w.nodeId === nodeId && w.status === 'Working')) return;
    const worker = s.nodes.find(n => n.id === nodeId);
    if (worker?.type !== 'aiCard' || !worker.data.activeRunId) return;
    const id = worker.data.activeRunId;
    if (stoppedRuns.has(id) || skippedRuns.has(id)) return;
    skippedRuns.add(id);
    await cancelAiRun(id);
  },

  stopNodeRun: async (nodeId) => {
    const node = get().nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== 'aiCard' || !node.data.activeRunId) return;
    const ids = node.data.connectedToWork
      ? get().nodes.flatMap(n => n.type === 'aiCard' && n.data.connectedToWork && n.data.activeRunId ? [n.data.activeRunId] : [])
      : [node.data.activeRunId];
    // A run may still be waiting for shared context before its CLI starts.
    ids.forEach(id => stoppedRuns.add(id));
    await Promise.all(ids.map(id => cancelAiRun(id)));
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
    get().openOutputBrowser(url);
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

  retryLastReview: async () => {
    const state = get();
    if (needsPermission(state)) return;
    const saved = savedReview(state);
    if (!saved) return;
    const { cfg, lead, request, replies, previous } = saved;
    const conversationId = state.activeConversationId;
    const prompt = buildLeadSynthesisPrompt({
      originalRequest: request.text,
      leadName: cfg.name,
      workerResults: replies,
    }) + `\n\nYou are now the lead reviewer. Complete the lead work originally assigned to ${previous}. The worker replies above are already complete. Check existing edits before changing files.`;
    set({ teamProgress: { conversationId, lead: cfg.name, started: Date.now(),
      workers: replies.map(r => ({ nodeId: r.nodeId, name: r.workerName, status: 'Received' })) } });
    try {
      const res = await executeSingleNodeDetailed(lead.id, prompt, request.text, {
        label: 'Retrying review', teamTurn: request.id, suppressEmptyOutputTrace: true,
      });
      if (get().activeConversationId !== conversationId) return;
      const clean = res.status === 'ok' ? sanitizeFinalAnswer(res.text) : '';
      if (clean) {
        const current = get().nodes.find(n => n.id === lead.id);
        if (current?.type === 'aiCard' && current.data.draft.trim() === request.text) {
          get().updateNodeDraft(lead.id, '');
        }
        writeFinalOutput(cfg.name, cfg.brand, clean, {
          traceSummary: summarizeText(`Retried review using ${replies.length} saved replies. ${clean}`, 100),
        });
      } else if (res.status === 'error' && !/stopped by user/i.test(res.error)) {
        writeFinalOutput(cfg.name, cfg.brand, buildSynthesisFallbackAnswer({
          leadName: cfg.name, synthesisError: res.error, workerResults: replies,
        }), { traceSummary: summarizeText(`Synthesis failed: ${res.error}`, 90) });
      }
    } finally {
      set(s => s.teamProgress?.conversationId === conversationId ? {
        teamProgress: undefined,
        conversations: s.activeConversationId === conversationId
          ? syncActiveConversation(s.conversations, conversationId, { nodes: s.nodes, edges: s.edges })
          : s.conversations,
      } : s);
      if (get().activeConversationId === conversationId && state.workspacePath) void get().refreshWorkspaceChanges();
      void get().refreshAccountsUsage();
    }
  },

  submitNodePrompt: async (nodeId, firstProvider) => {
    const state = get();
    if (needsPermission(state)) return;
    const target = state.nodes.find((n) => n.id === nodeId);
    if (!target || target.type !== 'aiCard') return;
    if (target.data.status === 'running') return;
    if (target.data.connectedToWork && state.nodes.some(n =>
      n.type === 'aiCard' && n.data.connectedToWork && n.data.status === 'running'
    )) return;
    const text = target.data.draft.trim();
    if (!text) return;

    const cfg = state.roleConfigs[target.data.providerId];
    if (!cfg) return;

    const mode = resolveEffectiveMode(cfg, state.apiKeys);
    const isConnected = target.data.connectedToWork;
    const isAutoLead = isConnected && state.wireMode === 'auto' && target.data.windowRole === 'lead';
    const solo = isAutoLead && firstProvider === LEAD_ONLY;
    const automatic = solo || restrictsHandoff(text) ? [] : Object.values(state.roleConfigs).filter(r =>
      r.enabled && r.id !== cfg.id && resolveEffectiveMode(r, state.apiKeys) !== 'app');
    const members = firstProvider === FULL_TEAM ? fullTeam(automatic) : automatic.filter(r => r.id === firstProvider);
    // Preserve the draft if the chosen recipients are no longer available.
    if (firstProvider && !solo && isAutoLead && (mode === 'app' || members.length < (firstProvider === FULL_TEAM ? 2 : 1))) return;
    const route = !isAutoLead || !automatic.length ? null : firstProvider
      ? { members, parallel: members.length > 1 }
      : namedTeam(text, automatic);
    const priorMessages = target.data.messages;

    const userMsg: CardMessage = {
      id: `u-${Date.now()}-${nextRunSeq++}`,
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

    let effectivePrompt = text;
    if (isAutoLead && !route) {
      const teammates = automatic.map(r => {
        const open = state.nodes.some(n => n.type === 'aiCard' && n.data.connectedToWork && n.data.providerId === r.id);
        return `- ${r.id} (${r.name}): ${r.strengths.join(', ') || 'General'} [${open ? 'already open' : 'auto-opens'}]`;
      });
      if (teammates.length > 0) {
        effectivePrompt =
          `${text}\n\n` +
          `[0 - Halo Auto Wire Team]\n` +
          `Available teammates (0 - Halo reuses open Together windows or auto-opens a new window for any teammate you delegate to):\n${teammates.join('\n')}\n\n` +
          `Halo routing: You are the lead. When the user explicitly requests a listed teammate, delegate their part even for a simple task. Otherwise answer simple requests directly.\n` +
          `Halo routing: Output only delegation tags for a handoff. Halo handles delivery and returns replies to you for final review. Do not invoke tools, files, or outside messaging to route the task. Respect any sharing restrictions.\n` +
          `Halo routing: Use one or more <delegate to="teammate_id">specific task</delegate> tags, substituting IDs from the list.\n` +
          `If building a UI/web prototype, include one complete runnable \`\`\`html ... \`\`\` block so 0 - Halo Play Preview can run it.`;
      }
    } else if (isConnected && !route) {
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

    const historyBlock = buildConversationHistoryBlock(priorMessages);
    if (historyBlock) {
      effectivePrompt = `${historyBlock}\n\n${effectivePrompt}`;
    }

    if (solo) effectivePrompt = `Answer directly as ${cfg.name}. No teammates were contacted. Do not delegate or claim a team review.\n\n${effectivePrompt}`;
    const contextCache = new Map<string, ReturnType<typeof queryAionMemory>>();
    const restoreDraft = () => {
      const current = get();
      if (current.activeConversationId !== state.activeConversationId) return;
      const lead = current.nodes.find(n => n.id === nodeId);
      if (lead?.type === 'aiCard' && !lead.data.draft && lead.data.providerId === cfg.id) {
        current.updateNodeDraft(nodeId, text);
      }
    };
    try {
      const leadPass1 = route
        ? { status: 'ok' as const, text: '' }
        : await executeSingleNodeDetailed(nodeId, effectivePrompt, text, {
            label: isAutoLead ? 'Planning' : 'Working', contextCache,
          });
      if (get().activeConversationId !== state.activeConversationId) return;
      if (leadPass1.status !== 'ok' && leadPass1.status !== 'empty') {
        if (isAutoLead && leadPass1.status === 'error') restoreDraft();
        return;
      }
      const answer = leadPass1.text;

      // Separate windows stay self-contained and never touch Output or spawn workers
      if (!isConnected) {
        return;
      }

      if (isAutoLead) {
        const delegations = route
          ? route.members.map(member => ({ to: member.id, prompt: text }))
          : parseDelegations(answer).filter(d => automatic.some(r => r.id === d.to));

        if (delegations.length > 0) {
          const parentNode = get().nodes.find((n) => n.id === nodeId);
          if (!parentNode) return;
          const usedWorkerIds = new Set<string>([nodeId]);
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
                position: workerSlot(get().nodes, parentNode, WORKER_WIN_W, WORKER_WIN_H),
              });
              usedWorkerIds.add(workerId);

              // Workers are placed alongside the lead.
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

            workerIds.push(workerId);
          });

          ensureOutputNode([nodeId, ...workerIds]);

          set({ teamProgress: {
            conversationId: state.activeConversationId,
            lead: cfg.name,
            started: Date.now(),
            workers: delegations.map((d, i) => ({ nodeId: workerIds[i], name: state.roleConfigs[d.to]?.name ?? d.to, status: 'Queued' })),
          } });
          const markWorker = (index: number, status: ReviewStatus) => set(s => {
            const review = s.teamProgress;
            if (review?.conversationId !== state.activeConversationId) return s;
            const workers = review.workers.map((w, i) => i === index ? { ...w, status } : w);
            return { teamProgress: { ...review, workers } };
          });
          const workerResults: WorkerSynthesisInput[] = [];
          // Custom CLI templates can resume a shared session. Keep those,
          // planner-generated steps and explicitly dependent work sequential.
          const parallel = Boolean(route?.parallel && (!state.workspacePath || state.generalPrefs.safeFolderEdits)
            && !/\b(?:sequentially|one at a time|in sequence|wait for|depends on)\b/i.test(text)
            && route.members.every(r => !r.isCustom && (resolveEffectiveMode(r, state.apiKeys) === 'api'
              || routedModel(r) || r.cliCommand === r.id)));
          const lanes = delegations.map(({to}) => {
            const role = state.roleConfigs[to];
            const via = routedModel(role);
            return via || to === 'agy' ? 'agy:' + (via || role.model || 'default') : to;
          });
          const replies: TraceEntry[] = [];
          let nextReply = 0;
          const recordReply = (i: number, entry: TraceEntry) => {
            replies[i] = entry;
            while (replies[nextReply]) appendTrace(replies[nextReply++]);
          };
          let interrupted = false;
          const dispatch = async (i: number) => {
            const step = delegations[i];
            const workerId = workerIds[i];
            const targetCfg = get().roleConfigs[step.to];
            const workerName = targetCfg?.name ?? step.to;
            const via = routedModel(targetCfg);
            const workerBrand = targetCfg?.brand ?? 'custom';

            markWorker(i, 'Working');
            setWireActive(nodeId, workerId, true);
            appendTrace({
              id: makeTraceId(`handoff-${workerId}`),
              from: cfg.name,
              fromBrand: cfg.brand,
              to: workerName,
              toBrand: workerBrand,
              summary: summarizeText(via ? `Via Agy · ${via} — ${step.prompt}` : step.prompt, 90),
              timestamp: nowLabel(),
            });

            const past = route && targetCfg
              ? workerHistory(priorMessages, state.nodes.find(n => n.id === workerId), targetCfg) : '';
            const workerRes = await executeSingleNodeDetailed(
              workerId,
              route
                ? [
                    `You are ${workerName}, the WORKER. ${cfg.name} is the separate lead who will review your reply.`,
                    'Halo has already delegated this request to you. Complete the worker portion directly.',
                    'If there are no role-specific steps, draft the requested answer. Respect shared constraints.',
                    ...(past ? [past] : []),
                    `Current task — Original request:\n${text}`,
                    `Your role is ${workerName} worker only. Instructions directed at the lead are for ${cfg.name}. Do not delegate.`,
                  ].join('\n\n')
                : `Task delegated by ${cfg.name}:\n${step.prompt}\n\nOriginal request:\n${text}`,
              step.prompt,
              { contextCache, teamTurn: route ? userMsg.id : undefined,
                suppressEmptyOutputTrace: true, activateOutputWire: false,
                isolatedWorker: parallel || Boolean(state.workspacePath), label: state.workspacePath && !parallel ? `Queue ${i + 1}/${delegations.length}` : delegations.length > 1 ? `Task ${i + 1} of ${delegations.length}` : 'Drafting' }
            );
            if (get().activeConversationId !== state.activeConversationId) return;
            setWireActive(nodeId, workerId, false);
            markWorker(i, workerRes.status === 'ok' ? 'Received'
              : workerRes.status === 'error' && workerRes.error === 'Skipped by user.' ? 'Skipped' : 'Failed');

            if (workerRes.status === 'error' && /stopped by user/i.test(workerRes.error)) {
              interrupted = true;
              restoreDraft();
              recordReply(i, {
                id: makeTraceId('stop'), from: workerName, fromBrand: workerBrand,
                to: cfg.name, toBrand: cfg.brand, summary: 'Stopped by user', timestamp: nowLabel(),
              });
              return;
            }
            if (workerRes.status === 'ok') {
              const cleanWorkerReply = sanitizeFinalAnswer(workerRes.text) || workerRes.text;
              workerResults[i] = {
                workerName,
                providerId: step.to,
                task: step.prompt,
                status: 'ok',
                reply: cleanWorkerReply,
              };
              recordReply(i, {
                id: makeTraceId(`reply-${workerId}`),
                from: workerName,
                fromBrand: workerBrand,
                to: cfg.name,
                toBrand: cfg.brand,
                summary: summarizeText(cleanWorkerReply, 90),
                timestamp: nowLabel(),
              });
            } else {
              const errMsg =
                workerRes.status === 'error'
                  ? workerRes.error
                  : workerRes.status === 'waiting_app'
                    ? 'Requires manual app handoff (no automatic response).'
                    : 'Returned an empty response.';
              workerResults[i] = {
                workerName,
                providerId: step.to,
                task: step.prompt,
                status: 'failed',
                error: errMsg,
              };
              recordReply(i, {
                id: makeTraceId(`reply-${workerId}`),
                from: workerName,
                fromBrand: workerBrand,
                to: cfg.name,
                toBrand: cfg.brand,
                summary: errMsg === 'Skipped by user.' ? errMsg : summarizeText(`Failed: ${errMsg}`, 90),
                timestamp: nowLabel(),
              });
            }
          };
          const stopped = () => interrupted || get().activeConversationId !== state.activeConversationId;
          await runDrafts(lanes, dispatch, stopped, parallel);
          if (stopped()) return;
          const failed = workerResults.filter(w => w.status === 'failed');
          const missing = failed.map(w => w.workerName).join(', ');
          const agyFailures = failed.filter(w => w.error !== 'Skipped by user.' &&
            (w.providerId === 'agy' || routedModel(state.roleConfigs[w.providerId])));
          const sharedWarning = agyFailures.length >= 2
            ? `${agyFailures.map(w => w.workerName).join(', ')} share Antigravity. Check its availability and quota.`
            : '';
          if (failed.length === workerResults.length && route) {
            restoreDraft();
            writeFinalOutput(cfg.name, cfg.brand, [
              '**Review unavailable.** No teammate returned an answer.',
              ...(sharedWarning ? [sharedWarning] : []),
              `Choose **${cfg.name} only** to answer without teammates.`,
              ...failed.map(w => `- ${w.workerName}: ${summarizeText(w.error || 'No response', 200)}`),
            ].join('\n'));
            return;
          }

          // Single final synthesis pass on the original Lead (no recursive delegation)
          const leadInitialNotes = sanitizeFinalAnswer(answer);
          const synthesisPrompt = buildLeadSynthesisPrompt({
            originalRequest: historyBlock ? `${historyBlock}\n\n${text}` : text,
            leadName: cfg.name,
            leadInitialNotes,
            workerResults,
          });
          const synthesisRes = await executeSingleNodeDetailed(nodeId, synthesisPrompt, text, {
            suppressEmptyOutputTrace: true,
            activateOutputWire: true,
            label: 'Reviewing', contextCache, teamTurn: route ? userMsg.id : undefined,
          });

          if (get().activeConversationId !== state.activeConversationId) return;
          if (synthesisRes.status === 'error' && /stopped by user/i.test(synthesisRes.error)) {
            restoreDraft();
            appendTrace({ id: makeTraceId('stop'), from: cfg.name, fromBrand: cfg.brand,
              to: 'Output', summary: 'Review stopped by user', timestamp: nowLabel() });
            return;
          }
          if (synthesisRes.status === 'ok') {
            const cleanFinal = sanitizeFinalAnswer(synthesisRes.text);
            if (cleanFinal) {
              writeFinalOutput(cfg.name, cfg.brand, failed.length
                ? `**Missing replies from ${missing}.**${sharedWarning ? ' ' + sharedWarning : ''}\n\n${cleanFinal}` : cleanFinal);
            } else {
              const reason = 'Lead synthesis returned only delegation markup without a final answer.';
              const fallback = buildSynthesisFallbackAnswer({
                leadName: cfg.name,
                synthesisError: reason,
                leadInitialNotes,
                workerResults,
              });
              writeFinalOutput(cfg.name, cfg.brand, fallback, {
                traceSummary: summarizeText(`Synthesis failed: ${reason}`, 90),
              });
            }
          } else {
            restoreDraft();
            const reason =
              synthesisRes.status === 'error'
                ? synthesisRes.error
                : synthesisRes.status === 'waiting_app'
                  ? 'Lead requires manual app handoff for synthesis.'
                  : 'Lead synthesis returned an empty response.';
            const fallback = buildSynthesisFallbackAnswer({
              leadName: cfg.name,
              synthesisError: reason,
              leadInitialNotes,
              workerResults,
            });
            writeFinalOutput(cfg.name, cfg.brand, fallback, {
              traceSummary: summarizeText(`Synthesis failed: ${reason}`, 90),
            });
          }
          return;
        }
      }

      if (state.wireMode === 'manual') {
        await runDownstreamManualWires(nodeId, answer, new Set([nodeId]));
      } else {
        ensureOutputNode([nodeId]);
        writeFinalOutput(cfg.name, cfg.brand, answer);
      }
    } finally {
      // A stopped run skips writeFinalOutput. Save the restored draft, final
      // trace entries and inactive wires together before leaving this turn.
      if (isAutoLead) set(s => {
        const active = s.activeConversationId === state.activeConversationId;
        if (!active && s.teamProgress?.conversationId !== state.activeConversationId) return s;
        return {
          teamProgress: undefined,
          conversations: active
            ? syncActiveConversation(s.conversations, s.activeConversationId, { nodes: s.nodes, edges: s.edges })
            : s.conversations,
        };
      });
      // Re-scan providers and the workspace once per request, not between CLI calls.
      const current = get();
      if (current.activeConversationId === state.activeConversationId &&
          isConnected && state.workspacePath) void current.refreshWorkspaceChanges();
      if (Object.keys(current.runProgress).length === 0) void current.refreshAccountsUsage();
    }
  },

  requestFocusNode: (nodeId) => {
    set({ focusRequest: { nodeId, nonce: nextFocusNonce++ } });
  },

  requestFitAll: (immediate = false) => {
    set({ focusRequest: { fitAll: true, immediate, nonce: nextFocusNonce++ } });
  },

  newConversation: (workspacePath) => {
    if (busyProject(get())) return;
    const ws = workspacePath === undefined ? get().workspacePath : workspacePath;
    const conv = createConversation(
      `conv-${Date.now()}-${nextConversationSeq++}`,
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
      workspaceChanges: null, scannedWorkspace: undefined, loadingChanges: false,
      outputExpanded: false,
      focusRequest: { fitAll: true, immediate: true, nonce: nextFocusNonce++ },
    }));
  },

  addProjectFolder: (path) => {
    const clean = path.trim();
    if (!clean || busyProject(get())) return;
    const current = get();
    if (current.projectPickerMode) set({ projectPickerMode: false });
    const existing = current.conversations.find(c => c.workspacePath === clean);
    if (current.workspacePath !== clean) {
      if (existing) current.switchConversation(existing.id);
      else if (!current.workspacePath && !current.nodes.some(n => n.type === 'aiCard' && (n.data.messages.length || n.data.draft))) {
        current.setWorkspacePath(clean);
      } else current.newConversation(clean);
    }
    set(s => ({
      projects: [clean, ...s.projects.filter(p => p !== clean)],
      projectPickerMode: false,
    }));
    persistState(get());
    get().openCanvasDirect();
    const active = get().conversations.find(c => c.id === get().activeConversationId);
    if (active) {
      clearPendingSave(active.id);
      void saveConversationDb(active);
    }
    void get().refreshWorkspaceChanges();
  },

  openCanvasDirect: () => {
    set((s) => ({
      focusRequest: { fitAll: true, immediate: true, nonce: nextFocusNonce++ },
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
        focusRequest: { nodeId: leadNodeId, nonce: nextFocusNonce++ },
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
    if (busyProject(get())) return;
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    schedulePersistConversation(target);
    set({
      activeConversationId: target.id,
      nodes: target.nodes,
      edges: target.edges,
      wireMode: target.wireMode,
      workspacePath: target.workspacePath,
      workspaceChanges: null, scannedWorkspace: undefined, loadingChanges: false,
      outputExpanded: false,
      focusRequest: { fitAll: true, immediate: true, nonce: nextFocusNonce++ },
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
        clearPendingSave(target.id);
        void saveConversationDb(target);
      }
      return { conversations: updated };
    });
  },

  deleteConversation: (id) => {
    if (busyProject(get())) return;
    const { conversations, activeConversationId } = get();
    if (conversations.length <= 1) return;
    clearPendingSave(id);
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
      workspaceChanges: null, scannedWorkspace: undefined, loadingChanges: false,
    });
    if (nextActive.workspacePath) {
      void get().refreshWorkspaceChanges();
    }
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

  const enabledSkills = state.skills.filter((sk) => sk.enabled && sk.isCustom);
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
      nextNodes.push({
        id: 'output',
        type: 'outputCard',
        position: outputSlot(nextNodes, sourceNodeIds),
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
      ...(!existingOutput && {
        focusRequest: { fitAll: true, nodeId: 'output', nonce: nextFocusNonce++ },
      }),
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

function writeFinalOutput(
  fromName: string,
  fromBrand: BrandIcon,
  markdown: string,
  options?: { traceSummary?: string }
) {
  const cleaned = sanitizeFinalAnswer(markdown);
  const preview = extractPreviewHtml(cleaned);
  const traceSummary = options?.traceSummary ?? summarizeText(cleaned, 90);
  useHaloStore.setState((s) => {
    const nextNodes: HaloNode[] = s.nodes.map((n) => {
      if (n.id !== 'output' || n.type !== 'outputCard') return n;
      return {
        ...n,
        data: {
          ...n.data,
          hasOutput: true,
          review: s.teamProgress?.conversationId === s.activeConversationId && s.teamProgress.lead === fromName
            ? {
                received: s.teamProgress.workers.filter(w => w.status === 'Received').length,
                total: s.teamProgress.workers.length,
                seconds: Math.round((Date.now() - s.teamProgress.started) / 1000),
              } : undefined,
          savedToAion: false,
          summary: summarizeText(cleaned, 180),
          answerMarkdown: cleaned,
          previewHtml: preview,
          trace: [
            ...n.data.trace,
            {
              id: makeTraceId('out'),
              from: fromName,
              fromBrand,
              to: 'Output',
              summary: traceSummary,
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

type NodeExecutionResult =
  | { status: 'ok'; text: string }
  | { status: 'empty'; text: '' }
  | { status: 'waiting_app'; text: null }
  | { status: 'error'; text: null; error: string };

async function executeSingleNodeDetailed(
  nodeId: string,
  prompt: string,
  traceSummary: string,
  options?: {
    label?: string;
    isolatedWorker?: boolean;
    teamTurn?: string;
    contextCache?: Map<string, ReturnType<typeof queryAionMemory>>;
    suppressEmptyOutputTrace?: boolean;
    activateOutputWire?: boolean;
  }
): Promise<NodeExecutionResult> {
  const state = useHaloStore.getState();
  const node = state.nodes.find((n) => n.id === nodeId);
  if (!node || node.type !== 'aiCard') {
    return { status: 'error', text: null, error: 'AI window was closed before running.' };
  }
  const cfg = state.roleConfigs[node.data.providerId];
  if (!cfg) {
    return { status: 'error', text: null, error: 'AI provider configuration is missing.' };
  }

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
    return { status: 'waiting_app', text: null };
  }

  const via = routedModel(cfg);
  const runId = `run-${nodeId}-${Date.now()}-${nextRunSeq++}`;
  const isConnected = node.data.connectedToWork;
  const shouldActivateOutputWire = isConnected && (options?.activateOutputWire ?? true);
  if (shouldActivateOutputWire) {
    setWireActive(nodeId, 'output', true);
  }

  useHaloStore.setState((s) => ({
    runProgress: {
      ...s.runProgress,
      [runId]: { label: options?.label ?? 'Working', since: Date.now() },
    },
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
    if (!state.workspacePath && state.aionEnabled && traceSummary.trim().length > 0) {
      const cached = options?.contextCache?.get(traceSummary);
      const lookup = cached ?? queryAionMemory(traceSummary, 3);
      options?.contextCache?.set(traceSummary, lookup);
      const aionRes = await lookup;
      if (useHaloStore.getState().activeConversationId !== state.activeConversationId) {
        return { status: 'error', text: null, error: 'Conversation changed' };
      }
      if (aionRes.excerpts.length > 0) {
        extraAionContext = formatAionContextBlock(aionRes.excerpts);
        if (!cached) appendTrace({
          id: makeTraceId('aion'),
          from: 'Aion Memory',
          fromBrand: 'aion',
          to: cfg.name,
          toBrand: cfg.brand,
          summary: `Shared ${aionRes.excerpts.length} note excerpt(s)`,
          timestamp: nowLabel(),
        });
      }
    }
    if (stoppedRuns.has(runId) || skippedRuns.has(runId)) throw new Error('Stopped by user.');

    const baseSystem = buildSystemPromptForNode(cfg);
    const finalSystem = [baseSystem, extraAionContext].filter(Boolean).join('\n\n') || undefined;

    const result = await runAiPrompt({
      runId,
      nodeId,
      providerId: cfg.id,
      mode,
      cliCommand: via ? 'agy' : cfg.cliCommand,
      prompt,
      systemPrompt: finalSystem,
      workspacePath: state.workspacePath ?? undefined,
      apiProvider: via ? undefined : cfg.apiProvider,
      apiKey: via ? undefined : resolveApiKey(cfg, state.apiKeys) || undefined,
      apiBaseUrl: via ? undefined : cfg.apiBaseUrl,
      model: via ?? cfg.model,
      effort: via ? undefined : node.data.effort,
      isolatedWorker: options?.isolatedWorker,
      roomId: state.activeConversationId,
    });

    if (useHaloStore.getState().activeConversationId !== state.activeConversationId) {
      return { status: 'error', text: null, error: 'Conversation changed' };
    }
    if (stoppedRuns.has(runId) || skippedRuns.has(runId)) throw new Error('Stopped by user.');
    const count = state.workspacePath ? result.reviewFiles ?? 0 : 0;
    const finalText = result.text.trim().replace(/\[([^\]\n]+)\]\(\.\/([^()\n]+)\)/g, (link, label, file) =>
      state.workspacePath && label === file ? '`' + file + '`' : link)
      + (count ? '\n\n**Project review** · Proposed ' + count + (count === 1 ? ' file.' : ' files.') + ' Open Project for current changes.' : '');
    if (count) state.setProjectOpen(true);
    const turn = options?.teamTurn && finalText ? { teamTurn: options.teamTurn, teamProvider: cfg.id } : {};
    useHaloStore.setState((s) => {
      const nextNodes: HaloNode[] = s.nodes.map((n) => {
        if (n.id !== nodeId || n.type !== 'aiCard') return n;
        const msgs = [...n.data.messages];
        const streamIdx = msgs.findIndex((m) => m.id === `stream-${runId}`);
        if (streamIdx >= 0) {
          msgs[streamIdx] = {
            ...msgs[streamIdx],
            ...turn,
            viaAgy: via,
            text: finalText || msgs[streamIdx].text,
            streaming: false,
          };
        } else if (finalText) {
          msgs.push({
            id: `stream-${runId}`,
            role: 'assistant',
            ...turn,
            viaAgy: via,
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

    if (shouldActivateOutputWire) {
      setWireActive(nodeId, 'output', false);
    }
    if (!finalText && isConnected && !options?.suppressEmptyOutputTrace) {
      appendTrace({
        id: makeTraceId('empty'),
        from: cfg.name,
        fromBrand: cfg.brand,
        to: 'Output',
        summary: `Completed (${traceSummary.slice(0, 50)}) with empty output`,
        timestamp: nowLabel(),
      });
    }
    return finalText ? { status: 'ok', text: finalText } : { status: 'empty', text: '' };
  } catch (err) {
    const message = stoppedRuns.has(runId) ? 'Stopped by user.' : err instanceof Error ? err.message : String(err);
    const errText = skippedRuns.has(runId) && !stoppedRuns.has(runId)
      ? 'Skipped by user.'
      : via && !/stopped by user/i.test(message)
        ? `Antigravity (${via}) failed. ${summarizeText(message, 240)}`
        : providerFailure(cfg.id, message);
    if (useHaloStore.getState().activeConversationId !== state.activeConversationId) {
      return { status: 'error', text: null, error: errText };
    }
    if (shouldActivateOutputWire) {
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
              ...n.data.messages.filter(m => m.id !== `stream-${runId}`),
              {
                id: `err-${Date.now()}-${nextRunSeq++}`,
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
    return { status: 'error', text: null, error: errText };
  } finally {
    stoppedRuns.delete(runId);
    skippedRuns.delete(runId);
    useHaloStore.setState(s => {
      const runProgress = { ...s.runProgress };
      delete runProgress[runId];
      if (s.activeConversationId !== state.activeConversationId) {
        // Never write a delayed response into a different chat with the same lead id.
        const chat = s.conversations.find(c => c.id === state.activeConversationId);
        if (chat) {
          const nodes = chat.nodes.map((n): HaloNode => {
            if (n.type !== 'aiCard' || n.id !== nodeId) return n;
            return { ...n, data: { ...n.data, activeRunId: null, status: 'idle',
              messages: [...n.data.messages.filter(m => m.id !== `stream-${runId}`),
                { id: `paused-${runId}`, role: 'system', timestamp: nowLabel(),
                  text: 'Run interrupted by a conversation change. Send again to retry.' }],
            } };
          });
          const edges = chat.edges.map(e => e.data?.active
            ? { ...e, data: { ...e.data, active: false } } : e);
          return { runProgress, conversations: syncActiveConversation(s.conversations, chat.id, { nodes, edges }) };
        }
      }
      return { runProgress };
    });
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
    ensureOutputNode([]);
    appendTrace({
      id: makeTraceId(`manual-${nextId}`),
      from: sourceCfg?.name ?? sourceId,
      fromBrand: sourceCfg?.brand ?? 'custom',
      to: nextCfg?.name ?? nextId,
      toBrand: nextCfg?.brand ?? 'custom',
      summary: summarizeText(upstreamText, 90),
      timestamp: nowLabel(),
    });
    const nextRes = await executeSingleNodeDetailed(
      nextId,
      `Previous output from ${sourceCfg?.name ?? sourceId}:\n\n${upstreamText}\n\nBuild on, review, or improve this result.`,
      upstreamText,
      { label: 'Following wire' }
    );
    if (useHaloStore.getState().activeConversationId !== state.activeConversationId) return;
    setWireActive(sourceId, nextId, false);
    if (nextRes.status === 'ok' && nextRes.text) {
      await runDownstreamManualWires(nextId, nextRes.text, visited);
    }
  }
}
