use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone)]
pub struct StorageState {
    pub db_path: PathBuf,
}

impl StorageState {
    pub fn new() -> Self {
        let local_root = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
        let base = local_root
            .as_ref()
            .map(|p| p.join("0 - Halo"))
            .or_else(|| {
                std::env::var_os("USERPROFILE")
                    .map(PathBuf::from)
                    .map(|p| p.join(".0-halo"))
            })
            .unwrap_or_else(|| PathBuf::from("."));
        let _ = fs::create_dir_all(&base);
        let db_path = base.join("ohalo.db");

        // Seamlessly migrate existing chats from the previous O-halo folder
        if !db_path.exists() {
            if let Some(root) = local_root {
                let legacy = root.join("O-halo").join("ohalo.db");
                if legacy.exists() {
                    let _ = fs::copy(&legacy, &db_path);
                }
            }
        }

        Self { db_path }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredConversation {
    pub id: String,
    pub title: String,
    pub updated_at: String,
    pub workspace_path: Option<String>,
    pub wire_mode: String,
    pub has_started: bool,
    pub nodes: serde_json::Value,
    pub edges: serde_json::Value,
}

fn unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn init_db(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Failed to create DB directory: {err}"))?;
    }
    let conn = Connection::open(path).map_err(|err| format!("Failed to open SQLite DB: {err}"))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         CREATE TABLE IF NOT EXISTS conversations (
             id TEXT PRIMARY KEY,
             title TEXT NOT NULL,
             updated_at TEXT NOT NULL,
             workspace_path TEXT,
             wire_mode TEXT NOT NULL,
             has_started INTEGER NOT NULL,
             nodes_json TEXT NOT NULL,
             edges_json TEXT NOT NULL,
             updated_ts INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS usage_events (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             provider_id TEXT NOT NULL,
             model TEXT,
             status TEXT NOT NULL,
             duration_ms INTEGER NOT NULL,
             created_ts INTEGER NOT NULL
         );",
    )
    .map_err(|err| format!("Failed to initialize SQLite schema: {err}"))?;
    Ok(conn)
}

pub fn load_all(path: &Path) -> Result<Vec<StoredConversation>, String> {
    let conn = init_db(path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, updated_at, workspace_path, wire_mode, has_started, nodes_json, edges_json
             FROM conversations
             ORDER BY updated_ts DESC",
        )
        .map_err(|err| format!("Failed to prepare load query: {err}"))?;

    let rows = stmt
        .query_map([], |row| {
            let nodes_raw: String = row.get(6)?;
            let edges_raw: String = row.get(7)?;
            let has_started_int: i64 = row.get(5)?;
            Ok(StoredConversation {
                id: row.get(0)?,
                title: row.get(1)?,
                updated_at: row.get(2)?,
                workspace_path: row.get(3)?,
                wire_mode: row.get(4)?,
                has_started: has_started_int != 0,
                nodes: serde_json::from_str(&nodes_raw).unwrap_or(serde_json::json!([])),
                edges: serde_json::from_str(&edges_raw).unwrap_or(serde_json::json!([])),
            })
        })
        .map_err(|err| format!("Failed to query conversations: {err}"))?;

    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|err| format!("Failed to read conversation row: {err}"))?);
    }
    Ok(out)
}

pub fn upsert_conversation(path: &Path, conv: &StoredConversation) -> Result<(), String> {
    let conn = init_db(path)?;
    let nodes_json =
        serde_json::to_string(&conv.nodes).map_err(|err| format!("Failed to serialize nodes: {err}"))?;
    let edges_json =
        serde_json::to_string(&conv.edges).map_err(|err| format!("Failed to serialize edges: {err}"))?;
    let has_started_int: i64 = if conv.has_started { 1 } else { 0 };
    let ts = unix_ms();

    conn.execute(
        "INSERT INTO conversations
            (id, title, updated_at, workspace_path, wire_mode, has_started, nodes_json, edges_json, updated_ts)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            updated_at = excluded.updated_at,
            workspace_path = excluded.workspace_path,
            wire_mode = excluded.wire_mode,
            has_started = excluded.has_started,
            nodes_json = excluded.nodes_json,
            edges_json = excluded.edges_json,
            updated_ts = excluded.updated_ts",
        params![
            conv.id,
            conv.title,
            conv.updated_at,
            conv.workspace_path,
            conv.wire_mode,
            has_started_int,
            nodes_json,
            edges_json,
            ts
        ],
    )
    .map_err(|err| format!("Failed to save conversation: {err}"))?;
    Ok(())
}

pub fn remove_conversation(path: &Path, id: &str) -> Result<(), String> {
    let conn = init_db(path)?;
    conn.execute("DELETE FROM conversations WHERE id = ?1", params![id])
        .map_err(|err| format!("Failed to delete conversation: {err}"))?;
    Ok(())
}

#[derive(Debug, Clone, Default)]
pub struct ProviderRunCounts {
    pub today: u32,
    pub week: u32,
}

pub fn record_usage_event(
    path: &Path,
    provider_id: &str,
    model: Option<&str>,
    status: &str,
    duration_ms: u64,
) -> Result<(), String> {
    let conn = init_db(path)?;
    let ts = unix_ms();
    conn.execute(
        "INSERT INTO usage_events (provider_id, model, status, duration_ms, created_ts)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![provider_id, model, status, duration_ms as i64, ts],
    )
    .map_err(|err| format!("Failed to record usage event: {err}"))?;
    Ok(())
}

pub fn get_usage_counts(path: &Path) -> Result<HashMap<String, ProviderRunCounts>, String> {
    let conn = init_db(path)?;
    let now = unix_ms();
    let day_cutoff = now.saturating_sub(86_400_000);
    let week_cutoff = now.saturating_sub(604_800_000);

    let mut stmt = conn
        .prepare(
            "SELECT provider_id,
                    SUM(CASE WHEN created_ts >= ?1 THEN 1 ELSE 0 END) AS today_count,
                    COUNT(*) AS week_count
             FROM usage_events
             WHERE created_ts >= ?2
             GROUP BY provider_id",
        )
        .map_err(|err| format!("Failed to prepare usage count query: {err}"))?;

    let rows = stmt
        .query_map(params![day_cutoff, week_cutoff], |row| {
            let provider_id: String = row.get(0)?;
            let today: i64 = row.get(1)?;
            let week: i64 = row.get(2)?;
            Ok((
                provider_id,
                ProviderRunCounts {
                    today: today.max(0) as u32,
                    week: week.max(0) as u32,
                },
            ))
        })
        .map_err(|err| format!("Failed to query usage counts: {err}"))?;

    let mut map = HashMap::new();
    for item in rows {
        let (provider_id, counts) =
            item.map_err(|err| format!("Failed to read usage count row: {err}"))?;
        map.insert(provider_id, counts);
    }
    Ok(map)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp_db_path(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ohalo_test_{label}_{}", unix_ms()));
        let _ = fs::create_dir_all(&dir);
        dir.join("test.db")
    }

    #[test]
    fn sqlite_crud_round_trip() {
        let db = temp_db_path("crud");
        let conv = StoredConversation {
            id: "c-1".to_string(),
            title: "First Canvas".to_string(),
            updated_at: "14:12".to_string(),
            workspace_path: Some("C:/demo".to_string()),
            wire_mode: "auto".to_string(),
            has_started: true,
            nodes: json!([{ "id": "win-lead-1" }]),
            edges: json!([]),
        };

        upsert_conversation(&db, &conv).expect("insert should succeed");
        let loaded = load_all(&db).expect("load should succeed");
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].title, "First Canvas");
        assert!(loaded[0].has_started);

        // Overwrite existing row
        let updated = StoredConversation {
            title: "Updated Canvas".to_string(),
            ..conv.clone()
        };
        upsert_conversation(&db, &updated).expect("update should succeed");
        let loaded_after = load_all(&db).expect("reload should succeed");
        assert_eq!(loaded_after.len(), 1);
        assert_eq!(loaded_after[0].title, "Updated Canvas");

        // Delete row
        remove_conversation(&db, "c-1").expect("delete should succeed");
        let loaded_empty = load_all(&db).expect("load after delete should succeed");
        assert!(loaded_empty.is_empty());

        if let Some(parent) = db.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }

    #[test]
    fn usage_events_counts_round_trip() {
        let db = temp_db_path("usage_events");
        record_usage_event(&db, "claude", Some("claude-sonnet-4"), "ok", 1200)
            .expect("insert claude ok");
        record_usage_event(&db, "claude", None, "error", 450).expect("insert claude error");
        record_usage_event(&db, "codex", Some("o3"), "ok", 900).expect("insert codex ok");

        // Insert older events directly to test 24h vs 7d boundaries
        {
            let conn = init_db(&db).expect("reopen db");
            let now = unix_ms();
            let three_days_ago = now - (3 * 86_400_000);
            let ten_days_ago = now - (10 * 86_400_000);
            conn.execute(
                "INSERT INTO usage_events (provider_id, model, status, duration_ms, created_ts)
                 VALUES (?1, NULL, 'ok', 100, ?2)",
                params!["claude", three_days_ago],
            )
            .expect("insert 3d old event");
            conn.execute(
                "INSERT INTO usage_events (provider_id, model, status, duration_ms, created_ts)
                 VALUES (?1, NULL, 'ok', 100, ?2)",
                params!["claude", ten_days_ago],
            )
            .expect("insert 10d old event");
        }

        let counts = get_usage_counts(&db).expect("get counts");
        let claude = counts.get("claude").expect("claude counts");
        assert_eq!(claude.today, 2);
        assert_eq!(claude.week, 3);
        let codex = counts.get("codex").expect("codex counts");
        assert_eq!(codex.today, 1);
        assert_eq!(codex.week, 1);

        if let Some(parent) = db.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }
}
