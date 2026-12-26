import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  AionQueryResult,
  AionSaveResult,
  Conversation,
  DetectedExtensions,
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
