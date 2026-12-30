import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  AccountUsageInfo,
  AionQueryResult,
  AionSaveResult,
  BrowserSyncRequest,
  Conversation,
  DetectedExtensions,
  LocalImagePayload,
  ProviderStatus,
  RunRequestPayload,
  RunResultPayload,
  StreamEventPayload,
  WorkspaceChanges,
} from '../types/halo';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const FALLBACK_PROVIDERS: ProviderStatus[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    kind: 'cli',
    installed: false,
    path: null,
    detail: 'Open in 0 - Halo desktop app to detect local CLIs',
  },
  {
    id: 'codex',
    name: 'Codex',
    kind: 'cli',
    installed: false,
    path: null,
    detail: 'Open in 0 - Halo desktop app to detect local CLIs',
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    kind: 'cli',
    installed: false,
    path: null,
    detail: 'Open in 0 - Halo desktop app to detect local CLIs',
  },
  {
    id: 'agy',
    name: 'Antigravity',
    kind: 'cli',
    installed: false,
    path: null,
    detail: 'Open in 0 - Halo desktop app to detect local CLIs',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    kind: 'cli',
    installed: false,
    path: null,
    detail: 'Open in 0 - Halo desktop app to detect local CLIs',
  },
  {
    id: 'aion',
    name: 'Aion Memory',
    kind: 'memory',
    installed: false,
    path: null,
    detail: 'Open in 0 - Halo desktop app to connect local vault',
  },
];

export async function detectProviders(): Promise<ProviderStatus[]> {
  if (!isTauriRuntime()) {
    return FALLBACK_PROVIDERS;
  }
  try {
    return await invoke<ProviderStatus[]>('detect_providers');
  } catch (err) {
    console.error('detect_providers failed', err);
    return FALLBACK_PROVIDERS;
  }
}

export async function detectExtensions(): Promise<DetectedExtensions> {
  if (!isTauriRuntime()) {
    return { skills: [], plugins: [], mcpServers: [] };
  }
  try {
    return await invoke<DetectedExtensions>('detect_extensions');
  } catch (err) {
    console.error('detect_extensions failed', err);
    return { skills: [], plugins: [], mcpServers: [] };
  }
}

export async function pickWorkspaceFolder(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title: 'Choose project folder for 0 - Halo',
  });
  return typeof selected === 'string' ? selected : null;
}

export async function runAiPrompt(request: RunRequestPayload): Promise<RunResultPayload> {
  if (!isTauriRuntime()) {
    throw new Error('Open 0 - Halo as a desktop app to run local AIs or APIs.');
  }
  return await invoke<RunResultPayload>('run_ai_prompt', { request });
}

export async function cancelAiRun(runId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke<boolean>('cancel_run', { runId });
  } catch (err) {
    console.error('cancel_run failed', err);
  }
}

export async function openExternalTarget(target: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(target, '_blank', 'noopener,noreferrer');
    return;
  }
  await invoke('open_external', { target });
}

export async function subscribeAiStream(
  handler: (event: StreamEventPayload) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return await listen<StreamEventPayload>('ai-stream', (event) => {
    handler(event.payload);
  });
}

// ---- Local SQLite conversation storage ----

export async function loadConversationsDb(): Promise<Conversation[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<Conversation[]>('load_conversations');
  } catch (err) {
    console.error('load_conversations failed', err);
    return [];
  }
}

export async function saveConversationDb(conversation: Conversation): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('save_conversation', { conversation });
  } catch (err) {
    console.error('save_conversation failed', err);
  }
}

export async function deleteConversationDb(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('delete_conversation_db', { id });
  } catch (err) {
    console.error('delete_conversation_db failed', err);
  }
}

// ---- Real Aion Memory read/save ----

export async function queryAionMemory(query: string, limit = 3): Promise<AionQueryResult> {
  if (!isTauriRuntime()) {
    return { status: 'offline', excerpts: [] };
  }
  try {
    return await invoke<AionQueryResult>('query_aion_memory', { query, limit });
  } catch (err) {
    console.warn('query_aion_memory skipped', err);
    return { status: 'error', excerpts: [] };
  }
}

export async function saveOutputToAion(request: {
  title: string;
  fact: string;
  project?: string | null;
  decision: string;
  nextStep: string;
}): Promise<AionSaveResult> {
  if (!isTauriRuntime()) {
    return { status: 'error', reason: 'Open 0 - Halo as a desktop app to save to Aion.' };
  }
  return await invoke<AionSaveResult>('save_output_to_aion', { request });
}

// ---- Workspace git status / changes ----

export async function getWorkspaceChanges(workspacePath: string): Promise<WorkspaceChanges> {
  if (!isTauriRuntime() || !workspacePath.trim()) {
    return { isGitRepo: false, files: [] };
  }
  try {
    return await invoke<WorkspaceChanges>('get_workspace_changes', { workspacePath });
  } catch (err) {
    console.error('get_workspace_changes failed', err);
    return { isGitRepo: false, files: [] };
  }
}

// ---- Accounts & usage ----

const FALLBACK_ACCOUNTS: AccountUsageInfo[] = [
  {
    id: 'agy',
    name: 'Antigravity',
    installed: false,
    loggedIn: false,
    planLabel: 'Desktop app',
    accountHint: null,
    statusNote: 'Open desktop app to check',
    meters: [],
    runsToday: 0,
    runsWeek: 0,
    canLogin: false,
  },
  {
    id: 'claude',
    name: 'Claude Code',
    installed: false,
    loggedIn: false,
    planLabel: 'Desktop app',
    accountHint: null,
    statusNote: 'Open desktop app to check',
    meters: [],
    runsToday: 0,
    runsWeek: 0,
    canLogin: false,
  },
  {
    id: 'codex',
    name: 'Codex',
    installed: false,
    loggedIn: false,
    planLabel: 'Desktop app',
    accountHint: null,
    statusNote: 'Open desktop app to check',
    meters: [],
    runsToday: 0,
    runsWeek: 0,
    canLogin: false,
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    installed: false,
    loggedIn: false,
    planLabel: 'Desktop app',
    accountHint: null,
    statusNote: 'Open desktop app to check',
    meters: [],
    runsToday: 0,
    runsWeek: 0,
    canLogin: false,
  },
];

export async function getAccountsAndUsage(): Promise<AccountUsageInfo[]> {
  if (!isTauriRuntime()) {
    return FALLBACK_ACCOUNTS;
  }
  try {
    return await invoke<AccountUsageInfo[]>('get_accounts_and_usage');
  } catch (err) {
    console.error('get_accounts_and_usage failed', err);
    return FALLBACK_ACCOUNTS;
  }
}

export async function launchProviderLogin(providerId: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('Open 0 - Halo as a desktop app to sign in to local AI accounts.');
  }
  return await invoke<string>('launch_provider_login', { providerId });
}

// ---- Local image reading ----

export async function readLocalImage(path: string): Promise<LocalImagePayload> {
  if (!isTauriRuntime()) {
    throw new Error('Open 0 - Halo as a desktop app to preview local image files.');
  }
  return await invoke<LocalImagePayload>('read_local_image', { path });
}

// ---- Embedded browser (native WebView2) ----

export async function browserSync(request: BrowserSyncRequest): Promise<string> {
  if (!isTauriRuntime()) {
    return request.url ?? '';
  }
  return await invoke<string>('browser_sync', { request });
}

export async function browserNavigate(url: string): Promise<string> {
  if (!isTauriRuntime()) {
    return url;
  }
  return await invoke<string>('browser_navigate', { url });
}

export async function browserAction(
  action: 'back' | 'forward' | 'reload' | 'hide' | 'close'
): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('browser_action', { action });
  } catch (err) {
    console.error(`browser_action(${action}) failed`, err);
  }
}

export async function browserGetUrl(): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  try {
    return await invoke<string | null>('browser_get_url');
  } catch (err) {
    console.error('browser_get_url failed', err);
    return null;
  }
}

export async function subscribeBrowserUrl(
  handler: (url: string) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return await listen<string>('halo-browser-url', (event) => {
    handler(event.payload);
  });
}

export async function listAgyModels(): Promise<[string, string][]> {
  if (!isTauriRuntime()) return [];
  return invoke<[string, string][]>('list_agy_models');
}
