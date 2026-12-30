//! Per-worker, disposable copies. A worker never commits changes to the source.
use ignore::WalkBuilder;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use tempfile::TempDir;

pub type Files = BTreeMap<String, String>;
pub const FILE_LIMIT: u64 = 512 * 1024;
const TOTAL_LIMIT: usize = 24 * 1024 * 1024;

pub fn linked(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    m.file_type().is_symlink()
}

pub fn root(path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    if !p.is_absolute() || !p.is_dir() || fs::symlink_metadata(p).map_or(true, |m| linked(&m)) {
        return Err("Choose an existing local folder, not a link.".into());
    }
    let p = dunce::canonicalize(p).map_err(|e| e.to_string())?;
    if p.parent().is_none()
        || p.to_string_lossy().starts_with(r"\\")
        || [
            "USERPROFILE",
            "HOME",
            "WINDIR",
            "LOCALAPPDATA",
            "APPDATA",
            "ProgramFiles",
        ]
        .iter()
        .filter_map(std::env::var_os)
        .any(|v| p == PathBuf::from(v))
    {
        return Err("Select a project folder inside this location.".into());
    }
    Ok(p)
}

pub fn allowed(name: &str) -> bool {
    let s = name.to_lowercase();
    !s.starts_with('.')
        && !s.ends_with(['.', ' '])
        && !s.is_empty()
        && !s.contains([':', '/', '\\', '\0', '\n', '\r'])
        && !matches!(
            s.as_str(),
            "node_modules"
                | "vendor"
                | "target"
                | "dist"
                | "build"
                | "coverage"
                | "out"
                | "__pycache__"
                | "venv"
                | "id_rsa"
                | "id_ed25519"
                | "desktop.ini"
                | "con"
                | "prn"
                | "aux"
                | "nul"
        )
        && ![
            "secret",
            "password",
            "credential",
            "private_key",
            "token.",
            "apikey",
            "api_key",
        ]
        .iter()
        .any(|k| s.contains(k))
        && ![
            ".env", ".pem", ".crt", ".key", ".pfx", ".p12", ".kdbx", ".sqlite", ".db", ".log",
            ".jks", ".der",
        ]
        .iter()
        .any(|k| s.ends_with(k))
}

pub fn sensitive(text: &str) -> bool {
    text.lines().any(|line| {
        let l = line.to_ascii_lowercase();
        l.contains("private key-----")
            || l.contains("ghp_")
            || l.contains("github_pat_")
            || l.contains("sk-proj-")
            || l.contains("akia") && l.len() >= 20
            || ([
                "api_key",
                "apikey",
                "password",
                "access_token",
                "client_secret",
                "authorization: bearer",
            ]
            .iter()
            .any(|k| l.contains(k))
                && (l.contains('=') || l.contains(':')))
    })
}

pub fn scan(dir: &Path) -> Result<Files, String> {
    let mut files = Files::new();
    let mut bytes = 0;
    let entries = WalkBuilder::new(dir)
        .follow_links(false)
        .parents(false)
        .git_global(false)
        .require_git(false)
        .max_depth(Some(24))
        .filter_entry(|e| {
            e.depth() == 0
                || (e.file_name().to_str().is_some_and(allowed)
                    && fs::symlink_metadata(e.path()).is_ok_and(|m| !linked(&m)))
        })
        .build();
    for item in entries {
        let e = item.map_err(|e| e.to_string())?;
        let p = e.path();
        let m = fs::symlink_metadata(p).map_err(|e| e.to_string())?;
        if linked(&m) || !m.is_file() || m.len() > FILE_LIMIT {
            continue;
        }
        let Ok(text) = fs::read_to_string(p) else {
            continue;
        };
        if text.contains('\0') || sensitive(&text) {
            continue;
        }
        bytes += text.len();
        if bytes > TOTAL_LIMIT || files.len() >= 3000 {
            return Err("Select a smaller subfolder (3,000 text files or 24 MiB maximum).".into());
        }
        files.insert(
            p.strip_prefix(dir)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/"),
            text,
        );
    }
    Ok(files)
}

pub struct Copy {
    pub dir: TempDir,
    pub before: Files,
}

impl Copy {
    pub fn new(source: Option<&str>) -> Result<Self, String> {
        let before = match source {
            Some(ws) => scan(&root(ws)?)?,
            None => Files::new(),
        };
        let dir = tempfile::Builder::new()
            .prefix("halo-task-")
            .tempdir()
            .map_err(|e| e.to_string())?;
        for (name, text) in &before {
            let path = dir.path().join(name);
            fs::create_dir_all(path.parent().unwrap())
                .and_then(|_| fs::write(path, text))
                .map_err(|e| e.to_string())?;
        }
        Ok(Self { dir, before })
    }

    pub fn proposal(&self) -> Result<String, String> {
        let mut changes = String::new();
        for (name, after) in scan(self.dir.path())? {
            if self.before.get(&name) == Some(&after) {
                continue;
            }
            let old = self.before.get(&name).map(String::as_str).unwrap_or("");
            let diff = similar::TextDiff::from_lines(old, &after)
                .unified_diff()
                .header(&name, &name)
                .to_string();
            if changes.len() + diff.len() > 5500 {
                changes.push_str(&format!("\nAdditional edits starting at {name} omitted. Reconstruct from the task and verify."));
                break;
            }
            changes.push_str(&diff);
        }
        Ok(changes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn simultaneous_edits_are_proposals_only() {
        let base = tempfile::tempdir().unwrap();
        let path = base.path().join("shared.txt");
        fs::write(&path, "original").unwrap();
        let a = Copy::new(base.path().to_str()).unwrap();
        let b = Copy::new(base.path().to_str()).unwrap();
        fs::write(a.dir.path().join("shared.txt"), "first").unwrap();
        fs::write(b.dir.path().join("shared.txt"), "second").unwrap();
        assert!(a.proposal().unwrap().contains("+first"));
        assert!(b.proposal().unwrap().contains("+second"));
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }
    #[test]
    fn ignores_secrets_builds_and_ignored_files() {
        let d = tempfile::tempdir().unwrap();
        for (path, text) in [
            (".env", "x"),
            (".gitignore", "cache.txt\n"),
            ("cache.txt", "x"),
            ("settings.ini", "password=example"),
            ("local.key", "x"),
            ("ok.md", "hi"),
        ] {
            fs::write(d.path().join(path), text).unwrap();
        }
        assert_eq!(
            scan(d.path()).unwrap().keys().collect::<Vec<_>>(),
            vec!["ok.md"]
        );
    }
}
