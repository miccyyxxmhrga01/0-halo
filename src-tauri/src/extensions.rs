use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedSkill {
    pub id: String,
    pub name: String,
    pub description: String,
    pub source: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedPlugin {
    pub id: String,
    pub name: String,
    pub description: String,
    pub source: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedMcpServer {
    pub id: String,
    pub name: String,
    pub source: String,
    pub transport: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedExtensions {
    pub skills: Vec<DetectedSkill>,
    pub plugins: Vec<DetectedPlugin>,
    pub mcp_servers: Vec<DetectedMcpServer>,
}

fn strip_quotes(value: &str) -> String {
    let trimmed = value.trim();
    if (trimmed.starts_with('"') && trimmed.ends_with('"'))
        || (trimmed.starts_with('\'') && trimmed.ends_with('\''))
    {
        if trimmed.len() >= 2 {
            return trimmed[1..trimmed.len() - 1].to_string();
        }
    }
    trimmed.to_string()
}

fn parse_skill_frontmatter(skill_md: &Path, fallback_name: &str) -> (String, String) {
    let Ok(content) = fs::read_to_string(skill_md) else {
        return (fallback_name.to_string(), "Local skill".to_string());
    };

    let mut name = fallback_name.to_string();
    let mut description = String::new();
    let mut in_frontmatter = false;

    for (idx, raw_line) in content.lines().take(45).enumerate() {
        let line = raw_line.trim();
        if idx == 0 && line == "---" {
            in_frontmatter = true;
            continue;
        }
        if in_frontmatter {
            if line == "---" {
                break;
            }
            if let Some(val) = line.strip_prefix("name:") {
                let parsed = strip_quotes(val);
                if !parsed.is_empty() {
                    name = parsed;
                }
            } else if let Some(val) = line.strip_prefix("description:") {
                let parsed = strip_quotes(val);
                if !parsed.is_empty() {
                    description = parsed;
                }
            }
        }
    }

    if description.is_empty() {
        description = "Local skill".to_string();
    }
    // Keep UI summaries concise
    if description.chars().count() > 140 {
        description = description.chars().take(137).collect::<String>() + "...";
    }
    (name, description)
}

fn scan_skills_dir(dir: &Path, source: &str, seen: &mut HashSet<String>, out: &mut Vec<DetectedSkill>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let skill_md = path.join("SKILL.md");
        if !skill_md.exists() {
            continue;
        }
        let folder_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("skill")
            .to_string();
        let (name, description) = parse_skill_frontmatter(&skill_md, &folder_name);
        let id = format!("{source}:{folder_name}");
        if seen.insert(id.clone()) {
            out.push(DetectedSkill {
                id,
                name,
                description,
                source: source.to_string(),
                path: path.to_string_lossy().to_string(),
            });
        }
    }
}

fn read_plugin_description(dir: &Path) -> String {
    let candidates = [
        dir.join("plugin.json"),
        dir.join(".claude-plugin").join("plugin.json"),
    ];
    for file in candidates {
        if let Ok(raw) = fs::read_to_string(&file) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(desc) = json["description"].as_str().map(str::trim) {
                    if !desc.is_empty() {
                        return if desc.chars().count() > 130 {
                            desc.chars().take(127).collect::<String>() + "..."
                        } else {
                            desc.to_string()
                        };
                    }
                }
            }
        }
    }
    "Installed local plugin".to_string()
}

fn scan_plugins_dir(
    dir: &Path,
    source: &str,
    skills_seen: &mut HashSet<String>,
    plugins_out: &mut Vec<DetectedPlugin>,
    skills_out: &mut Vec<DetectedSkill>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("plugin")
            .to_string();
        plugins_out.push(DetectedPlugin {
            id: format!("{source}:{name}"),
            name: name.clone(),
            description: read_plugin_description(&path),
            source: source.to_string(),
            path: path.to_string_lossy().to_string(),
        });

        let plugin_skills = path.join("skills");
        if plugin_skills.is_dir() {
            scan_skills_dir(&plugin_skills, "plugin", skills_seen, skills_out);
        }
    }
}

fn push_mcp(
    name: &str,
    source: &str,
    transport: &str,
    status: &str,
    seen: &mut HashSet<String>,
    out: &mut Vec<DetectedMcpServer>,
) {
    let clean = name.trim();
    if clean.is_empty() {
        return;
    }
    let key = format!("{source}:{}", clean.to_ascii_lowercase());
    if seen.insert(key.clone()) {
        out.push(DetectedMcpServer {
            id: key,
            name: clean.to_string(),
            source: source.to_string(),
            transport: transport.to_string(),
            status: status.to_string(),
        });
    }
}

fn scan_codex_mcp_names(config_path: &Path, seen: &mut HashSet<String>, out: &mut Vec<DetectedMcpServer>) {
    let Ok(content) = fs::read_to_string(config_path) else {
        return;
    };
    // Only extract server names from [mcp_servers.<name>] headers; never read env/tokens
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if let Some(inner) = line.strip_prefix("[mcp_servers.").and_then(|s| s.strip_suffix(']')) {
            let name = inner.trim();
            if !name.is_empty() && !name.contains('.') {
                push_mcp(name, "codex", "stdio", "detected", seen, out);
            }
        }
    }
}

fn scan_claude_mcp_names(config_path: &Path, seen: &mut HashSet<String>, out: &mut Vec<DetectedMcpServer>) {
    let Ok(content) = fs::read_to_string(config_path) else {
        return;
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) else {
        return;
    };
    // Extract top-level mcpServers keys only; never read args, headers, or env secrets
    if let Some(obj) = json["mcpServers"].as_object() {
        for key in obj.keys() {
            push_mcp(key, "claude", "stdio", "detected", seen, out);
        }
    }
}

pub fn scan_all_extensions() -> DetectedExtensions {
    let mut skills = Vec::new();
    let mut skills_seen = HashSet::new();
    let mut plugins = Vec::new();
    let mut mcp_servers = Vec::new();
    let mut mcp_seen = HashSet::new();

    let user_profile = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);

    if let Some(ref up) = user_profile {
        // Skills
        scan_skills_dir(&up.join(".agents").join("skills"), "agents", &mut skills_seen, &mut skills);

        // Plugins (and any skills bundled inside them)
        scan_plugins_dir(
            &up.join(".gemini").join("config").join("plugins"),
            "antigravity",
            &mut skills_seen,
            &mut plugins,
            &mut skills,
        );
        scan_plugins_dir(
            &up.join(".claude").join("plugins"),
            "claude",
            &mut skills_seen,
            &mut plugins,
            &mut skills,
        );

        // Antigravity MCP directories
        let agy_mcp = up.join(".gemini").join("antigravity").join("mcp");
        if let Ok(entries) = fs::read_dir(agy_mcp) {
            for entry in entries.flatten() {
                if entry.path().is_dir() {
                    if let Some(name) = entry.path().file_name().and_then(|s| s.to_str()) {
                        push_mcp(name, "antigravity", "stdio", "detected", &mut mcp_seen, &mut mcp_servers);
                    }
                }
            }
        }

        // Codex & Claude MCP names only
        scan_codex_mcp_names(&up.join(".codex").join("config.toml"), &mut mcp_seen, &mut mcp_servers);
        scan_claude_mcp_names(&up.join(".claude.json"), &mut mcp_seen, &mut mcp_servers);

        // Aion local vault readiness
        let vault_index = up
            .join("OneDrive")
            .join("Documents")
            .join("Obsidian Vault")
            .join("AI Memory")
            .join("Memory Index.md");
        let aion_runtime = local_app_data
            .as_ref()
            .map(|l| l.join("Programs").join("Aion").join("runtime").join("python.exe"))
            .filter(|p| p.exists())
            .or_else(|| {
                let venv = up.join("Aion-Memory").join(".venv").join("Scripts").join("python.exe");
                venv.exists().then_some(venv)
            });
        if vault_index.exists() && aion_runtime.is_some() {
            push_mcp("aion", "aion", "local", "ready", &mut mcp_seen, &mut mcp_servers);
        }
    }

    skills.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    plugins.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    mcp_servers.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    DetectedExtensions {
        skills,
        plugins,
        mcp_servers,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scan_all_extensions_succeeds() {
        let ext = scan_all_extensions();
        // Should execute cleanly without panicking and return well-formed entries
        for sk in &ext.skills {
            assert!(!sk.name.is_empty());
        }
        for pl in &ext.plugins {
            assert!(!pl.name.is_empty());
        }
        for mcp in &ext.mcp_servers {
            assert!(!mcp.name.is_empty());
        }
    }
}
