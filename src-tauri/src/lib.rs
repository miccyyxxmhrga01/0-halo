mod projects;
mod snapshot;
mod accounts;
mod aion;
mod browser;
mod extensions;
mod runner;
mod storage;

use accounts::{AccountUsageInfo};
use aion::{query_aion, save_to_aion, AionQueryResult, AionSaveRequest, AionSaveResult};
use browser::{
    control_browser, navigate_browser, sync_browser, BrowserState, BrowserSyncRequest,
};
use extensions::{scan_all_extensions, DetectedExtensions};
use runner::{
    execute_run, find_cli_path, get_workspace_changes_sync, open_external_target,
    read_local_image_sync, ActiveRuns, LocalImagePayload, RunRequest, RunResult, WorkspaceChanges,
    WorkspaceLocks,
};
use serde::Serialize;
use std::path::PathBuf;
use std::time::Instant;
use storage::{
    load_all, record_usage_event, remove_conversation, upsert_conversation, StorageState,
    StoredConversation,
};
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
    storage: State<'_, StorageState>,
    projects: State<'_, projects::Projects>,
    request: RunRequest,
) -> Result<RunResult, String> {
    let provider_id = request.provider_id.clone();
    let model = request.model.clone();
    let db_path = storage.db_path.clone();
    let started = Instant::now();

    let result = execute_run(app, &state, &locks, &projects, request).await;

    let duration_ms = started.elapsed().as_millis() as u64;
    let status = if result.is_ok() { "ok" } else { "error" };
    let _ = tokio::task::spawn_blocking(move || {
        let _ = record_usage_event(&db_path, &provider_id, model.as_deref(), status, duration_ms);
    })
    .await;

    result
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
async fn open_external(target: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || open_external_target(&target))
        .await
        .map_err(|err| format!("Failed to open external target: {err}"))?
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

#[tauri::command]
async fn get_accounts_and_usage(
    storage: State<'_, StorageState>,
) -> Result<Vec<AccountUsageInfo>, String> {
    let db_path = storage.db_path.clone();
    Ok(accounts::get_accounts_and_usage(&db_path).await)
}

#[tauri::command]
async fn launch_provider_login(provider_id: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || accounts::launch_provider_login(&provider_id))
        .await
        .map_err(|err| format!("Failed to launch sign-in: {err}"))?
}

#[tauri::command]
async fn read_local_image(path: String) -> Result<LocalImagePayload, String> {
    tokio::task::spawn_blocking(move || read_local_image_sync(&path))
        .await
        .map_err(|err| format!("Failed to read local image: {err}"))?
}

#[tauri::command]
async fn browser_sync(
    app: AppHandle,
    state: State<'_, BrowserState>,
    request: BrowserSyncRequest,
) -> Result<String, String> {
    let _guard = state.op_lock.lock().await;
    let state_owned = state.inner().clone();
    tokio::task::spawn_blocking(move || sync_browser(&app, &state_owned, request))
        .await
        .map_err(|err| format!("Failed to sync browser view: {err}"))?
}

#[tauri::command]
async fn browser_navigate(
    app: AppHandle,
    state: State<'_, BrowserState>,
    url: String,
) -> Result<String, String> {
    let _guard = state.op_lock.lock().await;
    let state_owned = state.inner().clone();
    tokio::task::spawn_blocking(move || navigate_browser(&app, &state_owned, &url))
        .await
        .map_err(|err| format!("Failed to navigate browser: {err}"))?
}

#[tauri::command]
async fn browser_action(
    app: AppHandle,
    state: State<'_, BrowserState>,
    action: String,
) -> Result<(), String> {
    let _guard = state.op_lock.lock().await;
    let state_owned = state.inner().clone();
    tokio::task::spawn_blocking(move || control_browser(&app, &state_owned, &action))
        .await
        .map_err(|err| format!("Failed to control browser: {err}"))?
}

#[tauri::command]
async fn browser_get_url(state: State<'_, BrowserState>) -> Result<Option<String>, String> {
    Ok(state.last_url.lock().ok().and_then(|g| g.clone()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ActiveRuns::default())
        .manage(projects::Projects::default())
        .manage(WorkspaceLocks::default())
        .manage(StorageState::new())
        .manage(BrowserState::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            projects::create_project,
            projects::open_project,
            projects::project_details,
            projects::review_project_edit,
            detect_providers,
            runner::list_agy_models,
            detect_extensions,
            run_ai_prompt,
            cancel_run,
            open_external,
            load_conversations,
            save_conversation,
            delete_conversation_db,
            query_aion_memory,
            save_output_to_aion,
            get_workspace_changes,
            get_accounts_and_usage,
            launch_provider_login,
            read_local_image,
            browser_sync,
            browser_navigate,
            browser_action,
            browser_get_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running 0 - Halo");
}
