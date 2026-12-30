use crate::runner::find_cli_path;
use crate::storage::{get_usage_counts, ProviderRunCounts};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::process::Command as TokioCommand;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const CLI_TIMEOUT: Duration = Duration::from_secs(6);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageMeter {
    pub label: String,
    pub remaining_percent: Option<f64>,
    pub resets_at: Option<String>,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountUsageInfo {
    pub id: String,
    pub name: String,
    pub installed: bool,
    pub logged_in: bool,
    pub plan_label: String,
    pub account_hint: Option<String>,
    pub status_note: Option<String>,
    pub meters: Vec<UsageMeter>,
    pub runs_today: u32,
    pub runs_week: u32,
    pub can_login: bool,
}

fn user_home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
}

fn build_background_cli_command(exe_path: &str, args: &[&str]) -> TokioCommand {
    let lower = exe_path.to_ascii_lowercase();
    let is_windows_script =
        cfg!(target_os = "windows") && (lower.ends_with(".cmd") || lower.ends_with(".bat"));

    let mut cmd = if is_windows_script {
        let mut c = TokioCommand::new("cmd.exe");
        c.arg("/D").arg("/C").arg(exe_path).args(args);
        c
    } else {
        let mut c = TokioCommand::new(exe_path);
        c.args(args);
        c
    };

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    cmd
}

async fn run_cli_capture(exe_path: &str, args: &[&str]) -> Option<(bool, String, String)> {
    let mut cmd = build_background_cli_command(exe_path, args);
    let output = tokio::time::timeout(CLI_TIMEOUT, cmd.output())
        .await
        .ok()?
        .ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    Some((output.status.success(), stdout, stderr))
}

fn format_unix_seconds_iso(secs: i64) -> String {
    if secs <= 0 {
        return String::new();
    }
    // Convert Unix timestamp (seconds) to UTC ISO-like string YYYY-MM-DDTHH:MM:SSZ without extra crates
    let days = secs.div_euclid(86_400);
    let secs_of_day = secs.rem_euclid(86_400);
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;

    // Howard Hinnant's civil_from_days algorithm
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };

    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn concise_agy_label(group: &str, metric: &str) -> String {
    let g_lower = group.to_ascii_lowercase();
    let m_lower = metric.to_ascii_lowercase();

    let family = if g_lower.contains("gemini") {
        "Gemini"
    } else if g_lower.contains("claude") || g_lower.contains("gpt") {
        "Claude/GPT"
    } else {
        group.trim()
    };

    let window = if m_lower.contains("weekly") {
        "Weekly"
    } else if m_lower.contains("five hour") || m_lower.contains("5h") || m_lower.contains("5-hour") {
        "5h"
    } else {
        metric.trim()
    };

    format!("{family} {window}").trim().to_string()
}

pub fn parse_agy_usage(stdout: &str) -> Vec<UsageMeter> {
    let mut meters = Vec::new();
    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if line.is_empty() || !line.contains('\t') {
            continue;
        }
        let parts: Vec<&str> = line.split('\t').map(str::trim).collect();
        if parts.len() < 3 {
            continue;
        }
        let group = parts[0];
        let metric = parts[1];
        let pct_raw = parts[2].trim_end_matches('%').trim();
        let remaining_percent = pct_raw.parse::<f64>().ok().map(|v| v.clamp(0.0, 100.0));
        if remaining_percent.is_none() {
            continue;
        }
        let resets_at = parts
            .get(3)
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        meters.push(UsageMeter {
            label: concise_agy_label(group, metric),
            remaining_percent,
            resets_at,
            detail: None,
        });
    }
    meters
}

#[derive(Debug, Default)]
struct ParsedClaudeAuth {
    logged_in: bool,
    plan_label: String,
    account_hint: Option<String>,
}

fn map_claude_plan(logged_in: bool, auth_method: Option<&str>, subscription_type: Option<&str>) -> String {
    if !logged_in {
        return "Signed out".to_string();
    }
    if let Some(sub) = subscription_type.map(|s| s.trim().to_ascii_lowercase()) {
        if sub.contains("max") {
            return "Claude Max".to_string();
        }
        if sub.contains("pro") {
            return "Claude Pro".to_string();
        }
        if sub.contains("team") {
            return "Claude Team".to_string();
        }
        if sub.contains("enterprise") {
            return "Claude Enterprise".to_string();
        }
        if !sub.is_empty() && sub != "none" {
            let mut chars = sub.chars();
            if let Some(first) = chars.next() {
                return format!("Claude {}{}", first.to_ascii_uppercase(), chars.as_str());
            }
        }
    }
    if let Some(method) = auth_method.map(|s| s.trim().to_ascii_lowercase()) {
        if method.contains("api") || method.contains("key") {
            return "API Key".to_string();
        }
        if method.contains("oauth") || method.contains("claude") || method.contains("console") {
            return "Claude Account".to_string();
        }
    }
    "Claude Account".to_string()
}

fn parse_claude_auth(stdout: &str) -> ParsedClaudeAuth {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(stdout.trim()) else {
        return ParsedClaudeAuth {
            logged_in: false,
            plan_label: "Unknown".to_string(),
            account_hint: None,
        };
    };
    let logged_in = val.get("loggedIn").and_then(|v| v.as_bool()).unwrap_or(false);
    let auth_method = val.get("authMethod").and_then(|v| v.as_str());
    let subscription_type = val.get("subscriptionType").and_then(|v| v.as_str());
    let email = val
        .get("email")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    ParsedClaudeAuth {
        logged_in,
        plan_label: map_claude_plan(logged_in, auth_method, subscription_type),
        account_hint: email,
    }
}

fn format_with_commas(n: u64) -> String {
    let s = n.to_string();
    let mut out = String::with_capacity(s.len() + s.len() / 3);
    for (i, ch) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(ch);
    }
    out
}

fn read_claude_stats_meter(home: &Path) -> Option<UsageMeter> {
    let path = home.join(".claude").join("stats-cache.json");
    let raw = std::fs::read_to_string(path).ok()?;
    let val: serde_json::Value = serde_json::from_str(&raw).ok()?;

    let total_messages = val.get("totalMessages").and_then(|v| v.as_u64());
    let latest_daily = val
        .get("dailyActivity")
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.last())
        .and_then(|item| {
            let date = item.get("date").and_then(|d| d.as_str())?;
            let count = item.get("messageCount").and_then(|c| c.as_u64())?;
            Some(format!("{date}: {} msgs", format_with_commas(count)))
        });

    let detail = match (total_messages, latest_daily) {
        (Some(total), Some(daily)) => Some(format!("{} total · {daily}", format_with_commas(total))),
        (Some(total), None) => Some(format!("{} total messages", format_with_commas(total))),
        (None, Some(daily)) => Some(daily),
        (None, None) => return None,
    };

    Some(UsageMeter {
        label: "Local History".to_string(),
        remaining_percent: None,
        resets_at: None,
        detail,
    })
}

fn map_codex_plan(plan_type: Option<&str>, auth_mode: Option<&str>) -> String {
    if let Some(plan) = plan_type.map(|s| s.trim().to_ascii_lowercase()) {
        return match plan.as_str() {
            "team" => "ChatGPT Team".to_string(),
            "plus" => "ChatGPT Plus".to_string(),
            "pro" => "ChatGPT Pro".to_string(),
            "free" => "ChatGPT Free".to_string(),
            "enterprise" => "ChatGPT Enterprise".to_string(),
            other if !other.is_empty() => {
                let mut chars = other.chars();
                match chars.next() {
                    Some(first) => format!("ChatGPT {}{}", first.to_ascii_uppercase(), chars.as_str()),
                    None => "ChatGPT".to_string(),
                }
            }
            _ => "ChatGPT".to_string(),
        };
    }
    if let Some(mode) = auth_mode.map(|s| s.trim().to_ascii_lowercase()) {
        if mode.contains("chatgpt") {
            return "ChatGPT".to_string();
        }
        if mode.contains("api") {
            return "API Key".to_string();
        }
    }
    "Signed in".to_string()
}

fn codex_window_label(window_minutes: Option<u64>, fallback: &str) -> String {
    match window_minutes {
        Some(m) if (10_000..=10_200).contains(&m) => "Weekly".to_string(),
        Some(m) if (280..=320).contains(&m) => "5h".to_string(),
        Some(m) if m >= 1440 && m % 1440 == 0 => format!("{}d", m / 1440),
        Some(m) if m >= 60 && m % 60 == 0 => format!("{}h", m / 60),
        Some(m) if m > 0 => format!("{m}m"),
        _ => fallback.to_string(),
    }
}

fn format_codex_reset_value(val: &serde_json::Value) -> Option<String> {
    match val {
        serde_json::Value::Number(n) => n.as_i64().map(format_unix_seconds_iso).filter(|s| !s.is_empty()),
        serde_json::Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        _ => None,
    }
}

fn format_rate_limit_reached(raw: &str) -> String {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.contains("credits") && lower.contains("depleted") {
        "Workspace credits depleted".to_string()
    } else if lower.contains("rate_limit") || lower.contains("limit_reached") {
        "Rate limit reached".to_string()
    } else {
        raw.replace('_', " ")
    }
}

#[derive(Debug, Default)]
struct ParsedCodexRateLimits {
    plan_type: Option<String>,
    meters: Vec<UsageMeter>,
    status_note: Option<String>,
}

fn parse_codex_rate_limits_value(rl: &serde_json::Value) -> Option<ParsedCodexRateLimits> {
    let obj = rl.as_object()?;
    let plan_type = obj
        .get("plan_type")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let mut meters = Vec::new();
    for (key, fallback) in [("primary", "5h"), ("secondary", "Weekly")] {
        if let Some(bucket) = obj.get(key).and_then(|v| v.as_object()) {
            let used = bucket.get("used_percent").and_then(|v| v.as_f64());
            let remaining_percent = used.map(|u| (100.0 - u).clamp(0.0, 100.0));
            let window_minutes = bucket.get("window_minutes").and_then(|v| v.as_u64());
            let resets_at = bucket.get("resets_at").and_then(format_codex_reset_value);
            if remaining_percent.is_some() || resets_at.is_some() {
                meters.push(UsageMeter {
                    label: codex_window_label(window_minutes, fallback),
                    remaining_percent,
                    resets_at,
                    detail: None,
                });
            }
        }
    }

    let status_note = obj
        .get("rate_limit_reached_type")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(format_rate_limit_reached);

    if meters.is_empty() && plan_type.is_none() && status_note.is_none() {
        return None;
    }

    Some(ParsedCodexRateLimits {
        plan_type,
        meters,
        status_note,
    })
}

fn extract_codex_rate_limits_from_line(line: &str) -> Option<ParsedCodexRateLimits> {
    if !line.contains("\"rate_limits\"") {
        return None;
    }
    let val: serde_json::Value = serde_json::from_str(line).ok()?;
    let rl = val
        .get("payload")
        .and_then(|p| p.get("rate_limits"))
        .or_else(|| val.get("rate_limits"))?;
    parse_codex_rate_limits_value(rl)
}

#[derive(Deserialize)]
struct CodexAuthModeOnly {
    auth_mode: Option<String>,
}

fn read_codex_auth_mode(home: &Path) -> Option<String> {
    // Only deserialize top-level "auth_mode"; never inspect tokens or API keys
    let path = home.join(".codex").join("auth.json");
    let raw = std::fs::read_to_string(path).ok()?;
    let parsed: CodexAuthModeOnly = serde_json::from_str(&raw).ok()?;
    parsed
        .auth_mode
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn collect_jsonl_files(dir: &Path, out: &mut Vec<(SystemTime, PathBuf)>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            collect_jsonl_files(&path, out);
        } else if path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("jsonl"))
        {
            let mtime = meta.modified().unwrap_or(UNIX_EPOCH);
            out.push((mtime, path));
        }
    }
}

async fn find_cli_path_async(name: &'static str) -> Option<String> {
    tokio::task::spawn_blocking(move || find_cli_path(name))
        .await
        .ok()
        .flatten()
}

fn read_file_tail_utf8(path: &Path, max_bytes: u64) -> Option<String> {
    let mut file = std::fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    if len > max_bytes {
        file.seek(SeekFrom::End(-(max_bytes as i64))).ok()?;
    }
    let mut buf = Vec::with_capacity(len.min(max_bytes) as usize);
    file.read_to_end(&mut buf).ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

fn scan_codex_latest_rate_limits(home: &Path) -> Option<ParsedCodexRateLimits> {
    const TAIL_BYTES: u64 = 262_144;
    let sessions_dir = home.join(".codex").join("sessions");
    if !sessions_dir.is_dir() {
        return None;
    }
    let mut files = Vec::new();
    collect_jsonl_files(&sessions_dir, &mut files);
    files.sort_by(|a, b| b.0.cmp(&a.0));

    for (_, path) in files.into_iter().take(5) {
        let Some(content) = read_file_tail_utf8(&path, TAIL_BYTES) else {
            continue;
        };
        for line in content.lines().rev() {
            if let Some(parsed) = extract_codex_rate_limits_from_line(line) {
                return Some(parsed);
            }
        }
    }
    None
}

async fn collect_agy(counts: &ProviderRunCounts) -> AccountUsageInfo {
    let exe = find_cli_path_async("agy").await;
    let installed = exe.is_some();
    let mut logged_in = false;
    let mut plan_label = if installed {
        "Not checked".to_string()
    } else {
        "Not installed".to_string()
    };
    let mut status_note = None;
    let mut meters = Vec::new();

    if let Some(exe_path) = exe {
        match run_cli_capture(&exe_path, &["usage"]).await {
            Some((ok, stdout, stderr)) => {
                let parsed = parse_agy_usage(&stdout);
                if ok && !parsed.is_empty() {
                    logged_in = true;
                    plan_label = "Antigravity".to_string();
                    meters = parsed;
                } else {
                    plan_label = "Signed out".to_string();
                    let err_snippet = stderr.trim();
                    if !err_snippet.is_empty() {
                        status_note = Some(err_snippet.lines().next().unwrap_or("").to_string());
                    }
                }
            }
            None => {
                plan_label = "Unavailable".to_string();
                status_note = Some("Usage check timed out".to_string());
            }
        }
    }

    AccountUsageInfo {
        id: "agy".to_string(),
        name: "Antigravity".to_string(),
        installed,
        logged_in,
        plan_label,
        account_hint: None,
        status_note,
        meters,
        runs_today: counts.today,
        runs_week: counts.week,
        can_login: installed,
    }
}

async fn collect_claude(counts: &ProviderRunCounts) -> AccountUsageInfo {
    let exe = find_cli_path_async("claude").await;
    let installed = exe.is_some();
    let mut logged_in = false;
    let mut plan_label = if installed {
        "Signed out".to_string()
    } else {
        "Not installed".to_string()
    };
    let mut account_hint = None;
    let mut status_note = None;
    let mut meters = Vec::new();

    if let Some(exe_path) = exe {
        match run_cli_capture(&exe_path, &["auth", "status"]).await {
            Some((_, stdout, _)) => {
                let parsed = parse_claude_auth(&stdout);
                logged_in = parsed.logged_in;
                plan_label = parsed.plan_label;
                account_hint = parsed.account_hint;
            }
            None => {
                plan_label = "Unavailable".to_string();
                status_note = Some("Status check timed out".to_string());
            }
        }
    }

    if let Some(home) = user_home_dir() {
        if let Some(meter) = read_claude_stats_meter(&home) {
            meters.push(meter);
        }
    }

    AccountUsageInfo {
        id: "claude".to_string(),
        name: "Claude Code".to_string(),
        installed,
        logged_in,
        plan_label,
        account_hint,
        status_note,
        meters,
        runs_today: counts.today,
        runs_week: counts.week,
        can_login: installed,
    }
}

async fn collect_codex(counts: &ProviderRunCounts) -> AccountUsageInfo {
    let exe = find_cli_path_async("codex").await;
    let installed = exe.is_some();
    let mut logged_in = false;
    let mut plan_label = if installed {
        "Signed out".to_string()
    } else {
        "Not installed".to_string()
    };
    let mut status_note = None;
    let mut meters = Vec::new();

    let home = user_home_dir();
    let auth_mode = home.as_deref().and_then(read_codex_auth_mode);

    if let Some(exe_path) = exe {
        match run_cli_capture(&exe_path, &["login", "status"]).await {
            Some((_, stdout, stderr)) => {
                let combined = format!("{stdout}\n{stderr}");
                if combined.to_ascii_lowercase().contains("logged in") {
                    logged_in = true;
                }
            }
            None => {
                plan_label = "Unavailable".to_string();
                status_note = Some("Status check timed out".to_string());
            }
        }
    }

    let rate_limits = match home.clone() {
        Some(h) => tokio::task::spawn_blocking(move || scan_codex_latest_rate_limits(&h))
            .await
            .ok()
            .flatten(),
        None => None,
    };
    if let Some(rl) = rate_limits {
        if logged_in {
            plan_label = map_codex_plan(rl.plan_type.as_deref(), auth_mode.as_deref());
        }
        meters = rl.meters;
        if rl.status_note.is_some() {
            status_note = rl.status_note;
        }
    } else if logged_in {
        plan_label = map_codex_plan(None, auth_mode.as_deref());
    }

    AccountUsageInfo {
        id: "codex".to_string(),
        name: "Codex".to_string(),
        installed,
        logged_in,
        plan_label,
        account_hint: auth_mode.filter(|m| !m.eq_ignore_ascii_case("chatgpt") || !logged_in),
        status_note,
        meters,
        runs_today: counts.today,
        runs_week: counts.week,
        can_login: installed,
    }
}

async fn collect_gemini(counts: &ProviderRunCounts) -> AccountUsageInfo {
    let exe = find_cli_path_async("gemini").await;
    let installed = exe.is_some();
    let mut logged_in = false;
    let mut plan_label = if installed {
        "Signed out".to_string()
    } else {
        "Not installed".to_string()
    };
    let mut account_hint = None;

    if let Some(home) = user_home_dir() {
        let gemini_dir = home.join(".gemini");
        let selected_type = std::fs::read_to_string(gemini_dir.join("settings.json"))
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|v| {
                v.get("security")
                    .and_then(|s| s.get("auth"))
                    .and_then(|a| a.get("selectedType"))
                    .and_then(|t| t.as_str())
                    .map(|s| s.trim().to_ascii_lowercase())
            });

        let active_account = std::fs::read_to_string(gemini_dir.join("google_accounts.json"))
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|v| {
                v.get("active")
                    .and_then(|a| a.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            });

        // Only check file existence for oauth_creds.json; NEVER read its contents
        let oauth_exists = gemini_dir.join("oauth_creds.json").exists();

        let is_google_selected = matches!(
            selected_type.as_deref(),
            Some("oauth-personal") | Some("google")
        );

        if active_account.is_some() || (is_google_selected && oauth_exists) {
            logged_in = true;
            plan_label = "Google Account".to_string();
            account_hint = active_account;
        }
    }

    AccountUsageInfo {
        id: "gemini".to_string(),
        name: "Gemini CLI".to_string(),
        installed,
        logged_in,
        plan_label,
        account_hint,
        status_note: None,
        meters: Vec::new(),
        runs_today: counts.today,
        runs_week: counts.week,
        can_login: installed,
    }
}

pub async fn get_accounts_and_usage(db_path: &Path) -> Vec<AccountUsageInfo> {
    let counts_map: HashMap<String, ProviderRunCounts> =
        get_usage_counts(db_path).unwrap_or_default();

    let agy_counts = counts_map.get("agy").cloned().unwrap_or_default();
    let claude_counts = counts_map.get("claude").cloned().unwrap_or_default();
    let codex_counts = counts_map.get("codex").cloned().unwrap_or_default();
    let gemini_counts = counts_map.get("gemini").cloned().unwrap_or_default();

    let (agy, claude, codex, gemini) = tokio::join!(
        collect_agy(&agy_counts),
        collect_claude(&claude_counts),
        collect_codex(&codex_counts),
        collect_gemini(&gemini_counts),
    );

    vec![agy, claude, codex, gemini]
}

fn quote_windows_cmd_exe(exe: &str) -> String {
    if exe.contains([' ', '\t', '&', '(', ')']) {
        format!("\"{exe}\"")
    } else {
        format!("\"{exe}\"")
    }
}

pub fn launch_provider_login(provider_id: &str) -> Result<String, String> {
    let (bin, login_args, label) = match provider_id.trim() {
        "claude" => ("claude", "auth login", "Claude Code"),
        "codex" => ("codex", "login", "Codex"),
        "agy" => ("agy", "login", "Antigravity"),
        "gemini" => ("gemini", "", "Gemini CLI"),
        other => {
            return Err(format!(
                "Unsupported provider '{other}'. Allowed: claude, codex, agy, gemini."
            ));
        }
    };

    let exe_path =
        find_cli_path(bin).ok_or_else(|| format!("{label} CLI ('{bin}') was not found on PATH."))?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let quoted_exe = quote_windows_cmd_exe(&exe_path);
        let inner = if login_args.is_empty() {
            quoted_exe
        } else {
            format!("{quoted_exe} {login_args}")
        };
        let raw_args = format!("/C start \"0 - Halo Sign In\" cmd.exe /K \"{inner}\"");
        std::process::Command::new("cmd.exe")
            .raw_arg(raw_args)
            .spawn()
            .map_err(|err| format!("Failed to open sign-in terminal for {label}: {err}"))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        let mut cmd = std::process::Command::new(&exe_path);
        if !login_args.is_empty() {
            cmd.args(login_args.split_whitespace());
        }
        cmd.spawn()
            .map_err(|err| format!("Failed to launch {label} login: {err}"))?;
    }

    Ok(format!(
        "Opened sign-in terminal for {label}. Complete sign-in there, then refresh accounts."
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_agy_usage_output() {
        let sample = "\
Gemini Models\tWeekly Limit Remaining\t95%\t2027-01-03T02:50:37Z
Gemini Models\tFive Hour Limit Remaining\t94%\t2026-12-29T13:51:52Z
Claude and GPT models\tWeekly Limit Remaining\t100%\t
Claude and GPT models\tFive Hour Limit Remaining\t100%\t
";
        let meters = parse_agy_usage(sample);
        assert_eq!(meters.len(), 4);
        assert_eq!(meters[0].label, "Gemini Weekly");
        assert_eq!(meters[0].remaining_percent, Some(95.0));
        assert_eq!(meters[0].resets_at.as_deref(), Some("2027-01-03T02:50:37Z"));
        assert_eq!(meters[1].label, "Gemini 5h");
        assert_eq!(meters[1].remaining_percent, Some(94.0));
        assert_eq!(meters[2].label, "Claude/GPT Weekly");
        assert_eq!(meters[2].remaining_percent, Some(100.0));
        assert_eq!(meters[2].resets_at, None);
        assert_eq!(meters[3].label, "Claude/GPT 5h");
    }

    #[test]
    fn parse_claude_auth_json() {
        let signed_out = r#"{"loggedIn":false,"authMethod":"none","apiProvider":"firstParty"}"#;
        let out = parse_claude_auth(signed_out);
        assert!(!out.logged_in);
        assert_eq!(out.plan_label, "Signed out");
        assert_eq!(out.account_hint, None);

        let max_user = r#"{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max","email":"dev@example.com"}"#;
        let parsed = parse_claude_auth(max_user);
        assert!(parsed.logged_in);
        assert_eq!(parsed.plan_label, "Claude Max");
        assert_eq!(parsed.account_hint.as_deref(), Some("dev@example.com"));

        let api_user = r#"{"loggedIn":true,"authMethod":"apiKey","subscriptionType":null}"#;
        let parsed_api = parse_claude_auth(api_user);
        assert!(parsed_api.logged_in);
        assert_eq!(parsed_api.plan_label, "API Key");
    }

    #[test]
    fn parse_codex_rate_limits_json() {
        let line = r#"{"type":"event_msg","payload":{"type":"token_count","rate_limits":{"limit_id":"codex","primary":{"used_percent":13.0,"window_minutes":300,"resets_at":1798553060},"secondary":{"used_percent":18.0,"window_minutes":10080,"resets_at":1799116281},"plan_type":"team","rate_limit_reached_type":"workspace_owner_credits_depleted"}}}"#;
        let parsed = extract_codex_rate_limits_from_line(line).expect("should parse rate_limits");
        assert_eq!(parsed.plan_type.as_deref(), Some("team"));
        assert_eq!(map_codex_plan(parsed.plan_type.as_deref(), Some("chatgpt")), "ChatGPT Team");
        assert_eq!(parsed.meters.len(), 2);
        assert_eq!(parsed.meters[0].label, "5h");
        assert_eq!(parsed.meters[0].remaining_percent, Some(87.0));
        assert!(parsed.meters[0].resets_at.as_deref().unwrap_or("").ends_with('Z'));
        assert_eq!(parsed.meters[1].label, "Weekly");
        assert_eq!(parsed.meters[1].remaining_percent, Some(82.0));
        assert_eq!(parsed.status_note.as_deref(), Some("Workspace credits depleted"));
    }
}
