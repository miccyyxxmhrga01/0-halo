use serde::{Deserialize, Serialize};
use serde_json::json;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::process::Command as TokioCommand;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AionExcerpt {
    pub title: String,
    pub path: String,
    pub excerpt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AionQueryResult {
    pub status: String,
    pub excerpts: Vec<AionExcerpt>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AionSaveRequest {
    pub title: String,
    pub fact: String,
    pub project: Option<String>,
    pub decision: String,
    pub next_step: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AionSaveResult {
    pub status: String,
    pub path: Option<String>,
    pub title: Option<String>,
    pub reason: Option<String>,
}

fn find_aion_runtime_and_vault() -> Result<(PathBuf, PathBuf), String> {
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let user_profile = std::env::var_os("USERPROFILE").map(PathBuf::from);

    let mut runtime_candidates: Vec<PathBuf> = Vec::new();
    if let Some(ref lad) = local_app_data {
        runtime_candidates.push(lad.join("Programs").join("Aion").join("runtime").join("python.exe"));
    }
    if let Some(ref up) = user_profile {
        runtime_candidates.push(up.join("Aion-Memory").join(".venv").join("Scripts").join("python.exe"));
    }

    let py_exe = runtime_candidates
        .into_iter()
        .find(|p| p.exists())
        .ok_or_else(|| "Aion Python runtime was not found on this PC.".to_string())?;

    let vault_root = user_profile
        .map(|up| {
            up.join("OneDrive")
                .join("Documents")
                .join("Obsidian Vault")
                .join("AI Memory")
        })
        .filter(|p| p.join("Memory Index.md").exists())
        .ok_or_else(|| "Aion AI Memory vault was not found.".to_string())?;

    Ok((py_exe, vault_root))
}

async fn run_aion_python(
    py_exe: &PathBuf,
    script: &str,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let mut cmd = TokioCommand::new(py_exe);
    cmd.args(["-c", script])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|err| format!("Failed to start Aion runtime: {err}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        let bytes = serde_json::to_vec(&payload)
            .map_err(|err| format!("Failed to encode Aion request: {err}"))?;
        let _ = stdin.write_all(&bytes).await;
        let _ = stdin.shutdown().await;
    }

    let output = tokio::time::timeout(Duration::from_secs(20), child.wait_with_output())
        .await
        .map_err(|_| "Aion request timed out.".to_string())?
        .map_err(|err| format!("Failed waiting for Aion runtime: {err}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "Aion command failed.".to_string()
        } else {
            stderr
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let trimmed = stdout.trim();
    serde_json::from_str(trimmed)
        .map_err(|err| format!("Invalid JSON returned by Aion ({err}): {trimmed}"))
}

pub async fn query_aion(query: String, limit: u32) -> Result<AionQueryResult, String> {
    let clean_query = query.trim().to_string();
    if clean_query.is_empty() {
        return Ok(AionQueryResult {
            status: "empty_query".to_string(),
            excerpts: Vec::new(),
        });
    }

    let (py_exe, vault_root) = find_aion_runtime_and_vault()?;
    let script = r#"
import json, sys
from pathlib import Path
from aion_memory.store import Vault
from aion_memory.knowledge import ask, Question

req = json.loads(sys.stdin.read() or "{}")
root = Path(req["vault"])
query = str(req.get("query", "")).strip()
limit = max(1, min(10, int(req.get("limit", 3))))

vault = Vault(root)
res = ask(vault, Question(query=query, limit=limit, mode="keyword"))
excerpts = []
for src in (res.get("sources") or [])[:limit]:
    if isinstance(src, dict):
        excerpts.append({
            "title": str(src.get("title") or src.get("path") or "Note"),
            "path": str(src.get("path") or ""),
            "excerpt": str(src.get("excerpt") or src.get("text") or "")[:360],
        })

if not excerpts:
    for hit in vault.search_memories(query)[:limit]:
        try:
            note = vault.read_memory(hit.path)
            body = (note.content or "").strip()[:360]
        except Exception:
            body = ""
        excerpts.append({
            "title": str(getattr(hit, "title", "") or hit.path),
            "path": str(hit.path),
            "excerpt": body,
        })

status = "ok" if excerpts else str(res.get("status") or "no_evidence")
print(json.dumps({"status": status, "excerpts": excerpts}))
"#;

    let payload = json!({
        "vault": vault_root.to_string_lossy().to_string(),
        "query": clean_query,
        "limit": limit.clamp(1, 10),
    });

    let value = run_aion_python(&py_exe, script, payload).await?;
    serde_json::from_value(value).map_err(|err| format!("Failed to parse Aion query result: {err}"))
}

pub async fn save_to_aion(req: AionSaveRequest) -> Result<AionSaveResult, String> {
    let (py_exe, vault_root) = find_aion_runtime_and_vault()?;
    let script = r#"
import json, sys
from pathlib import Path
from aion_memory.shared import SharedVault
from aion_memory.automatic import Candidate, capture

req = json.loads(sys.stdin.read() or "{}")
root = Path(req["vault"])
vault = SharedVault(root, "0 - Halo")

candidate = Candidate(
    title=str(req.get("title", "0 - Halo Output"))[:120],
    fact=str(req.get("fact", ""))[:1200],
    category="milestone",
    project=req.get("project") or None,
    decision=str(req.get("decision", ""))[:400],
    next_step=str(req.get("nextStep", ""))[:400],
)

result = capture(vault, candidate)
print(json.dumps({
    "status": str(getattr(result, "status", "unknown")),
    "path": getattr(result, "path", None),
    "title": getattr(result, "title", None),
    "reason": getattr(result, "reason", None),
}))
"#;

    let payload = json!({
        "vault": vault_root.to_string_lossy().to_string(),
        "title": req.title,
        "fact": req.fact,
        "project": req.project,
        "decision": req.decision,
        "nextStep": req.next_step,
    });

    let value = run_aion_python(&py_exe, script, payload).await?;
    serde_json::from_value(value).map_err(|err| format!("Failed to parse Aion save result: {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn aion_query_runs_against_local_vault() {
        if find_aion_runtime_and_vault().is_err() {
            return;
        }
        let res = query_aion("O-halo".to_string(), 2)
            .await
            .expect("live Aion vault query should succeed");
        assert!(!res.status.is_empty());
    }
}
