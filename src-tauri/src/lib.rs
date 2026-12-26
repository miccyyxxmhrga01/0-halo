mod aion;
mod extensions;
mod runner;
mod storage;

use aion::{query_aion, save_to_aion, AionQueryResult, AionSaveRequest, AionSaveResult};
use extensions::{scan_all_extensions, DetectedExtensions};
use runner::{
    execute_run, find_cli_path, get_workspace_changes_sync, open_external_target, ActiveRuns,
    RunRequest, RunResult, WorkspaceChanges, WorkspaceLocks,
};
use serde::Serialize;
use std::path::PathBuf;
use storage::{load_all, remove_conversation, upsert_conversation, StorageState, StoredConversation};
use tauri::{AppHandle, State};

#[derive(Debug, Clone, Serialize)]
pub struct ProviderStatus {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub installed: bool,
    pub path: Option<String>,
    pub detail: Option<String>,
}

fn detect_aion() -> ProviderStatus {
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let user_profile = std::env::var_os("USERPROFILE").map(PathBuf::from);

    let mut runtime_candidates: Vec<PathBuf> = Vec::new();
    if let Some(ref lad) = local_app_data {
        runtime_candidates.push(lad.join("Programs").join("Aion").join("runtime").join("python.exe"));
    }
    if let Some(ref up) = user_profile {
        runtime_candidates.push(up.join("Aion-Memory").join(".venv").join("Scripts").join("python.exe"));
    }

    let found_runtime = runtime_candidates.into_iter().find(|p| p.exists());

    let vault_index = user_profile.as_ref().map(|up| {
        up.join("OneDrive")
            .join("Documents")
            .join("Obsidian Vault")
            .join("AI Memory")
            .join("Memory Index.md")
    });

    let found_vault = vault_index.filter(|p| p.exists());

    let installed = found_runtime.is_some() && found_vault.is_some();
    let detail = match (&found_runtime, &found_vault) {
        (Some(_), Some(_)) => Some("Runtime and AI Memory vault ready".to_string()),
        (Some(_), None) => Some("Runtime found; AI Memory vault not found".to_string()),
        (None, Some(_)) => Some("Vault found; Aion runtime not found".to_string()),
        (None, None) => Some("Aion runtime and vault not found".to_string()),
    };

    ProviderStatus {
        id: "aion".to_string(),
        name: "Aion Memory".to_string(),
        kind: "memory".to_string(),
        installed,
        path: found_runtime
            .or(found_vault)
            .map(|p| p.to_string_lossy().to_string()),
        detail,
    }
}

#[tauri::command]
async fn detect_providers() -> Result<Vec<ProviderStatus>, String> {
    tokio::task::spawn_blocking(|| {
        let cli_specs = [
            ("claude", "Claude Code", "cli"),
            ("codex", "Codex", "cli"),
            ("gemini", "Gemini CLI", "cli"),
            ("agy", "Antigravity", "cli"),
            ("ollama", "Ollama", "cli"),
        ];

        let mut results: Vec<ProviderStatus> = cli_specs
            .into_iter()
            .map(|(id, name, kind)| {
                let path = find_cli_path(id);
                let installed = path.is_some();
                let detail = if installed {
                    Some("Local CLI detected".to_string())
                } else {
                    Some("CLI not found on PATH".to_string())
                };
                ProviderStatus {
                    id: id.to_string(),
                    name: name.to_string(),
                    kind: kind.to_string(),
                    installed,
                    path,
                    detail,
                }
            })
            .collect();

        results.push(detect_aion());
        results
    })
    .await
    .map_err(|err| format!("Failed to scan providers: {err}"))
}

#[tauri::command]
async fn run_ai_prompt(
    app: AppHandle,
    state: State<'_, ActiveRuns>,
    locks: State<'_, WorkspaceLocks>,
    request: RunRequest,
) -> Result<RunResult, String> {
    execute_run(app, &state, &locks, request).await
}

#[tauri::command]
async fn cancel_run(state: State<'_, ActiveRuns>, run_id: String) -> Result<bool, String> {
    let tx = {
        let mut map = state.0.lock().await;
        map.remove(&run_id)
    };
    if let Some(sender) = tx {
        let _ = sender.send(());
        Ok(true)
    } else {
        Ok(false)
    }
}

#[tauri::command]
fn open_external(target: String) -> Result<(), String> {
    open_external_target(&target)
}

#[tauri::command]
async fn detect_extensions() -> Result<DetectedExtensions, String> {
    tokio::task::spawn_blocking(scan_all_extensions)
        .await
        .map_err(|err| format!("Failed to scan extensions: {err}"))
}

#[tauri::command]
async fn load_conversations(storage: State<'_, StorageState>) -> Result<Vec<StoredConversation>, String> {
    let db_path = storage.db_path.clone();
    tokio::task::spawn_blocking(move || load_all(&db_path))
        .await
        .map_err(|err| format!("Failed to load conversations: {err}"))?
}

#[tauri::command]
async fn save_conversation(
    storage: State<'_, StorageState>,
    conversation: StoredConversation,
) -> Result<(), String> {
    let db_path = storage.db_path.clone();
    tokio::task::spawn_blocking(move || upsert_conversation(&db_path, &conversation))
        .await
        .map_err(|err| format!("Failed to save conversation: {err}"))?
}

#[tauri::command]
async fn delete_conversation_db(storage: State<'_, StorageState>, id: String) -> Result<(), String> {
    let db_path = storage.db_path.clone();
    tokio::task::spawn_blocking(move || remove_conversation(&db_path, &id))
        .await
        .map_err(|err| format!("Failed to delete conversation: {err}"))?
}

#[tauri::command]
async fn query_aion_memory(query: String, limit: Option<u32>) -> Result<AionQueryResult, String> {
    query_aion(query, limit.unwrap_or(3)).await
}

#[tauri::command]
async fn save_output_to_aion(request: AionSaveRequest) -> Result<AionSaveResult, String> {
    save_to_aion(request).await
}

#[tauri::command]
async fn get_workspace_changes(workspace_path: String) -> Result<WorkspaceChanges, String> {
    tokio::task::spawn_blocking(move || get_workspace_changes_sync(&workspace_path))
        .await
        .map_err(|err| format!("Failed to inspect workspace changes: {err}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ActiveRuns::default())
        .manage(WorkspaceLocks::default())
        .manage(StorageState::new())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            detect_providers,
            detect_extensions,
            run_ai_prompt,
            cancel_run,
            open_external,
            load_conversations,
            save_conversation,
            delete_conversation_db,
            query_aion_memory,
            save_output_to_aion,
            get_workspace_changes
        ])
        .run(tauri::generate_context!())
        .expect("error while running 0 - Halo");
}
