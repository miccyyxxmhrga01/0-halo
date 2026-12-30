//! A project is approved per room and per app session. Only text edits can be
//! accepted, one file at a time, against the exact bytes the agent saw.
use crate::snapshot::{self, Files};
use serde::Serialize;
use std::{
    collections::{BTreeMap, HashMap},
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};
use tauri::State;

#[derive(Default)]
pub struct Projects(Mutex<HashMap<String, Room>>);
struct Room {
    path: PathBuf,
    approved: bool,
    pending: BTreeMap<String, Edit>,
    applied: Vec<String>,
}
struct Edit {
    id: u64,
    before: Option<String>,
    after: String,
}
#[derive(Serialize)]
pub struct Review {
    id: u64,
    name: String,
    diff: String,
}
#[derive(Serialize)]
pub struct Details {
    path: String,
    files: Vec<String>,
    approved: bool,
    reviews: Vec<Review>,
    applied: Vec<String>,
    git: bool,
}
static NEXT: AtomicU64 = AtomicU64::new(1);

fn target(root: &Path, name: &str) -> Result<PathBuf, String> {
    if name.split('/').any(|s| !snapshot::allowed(s)) || name.len() > 420 {
        return Err("Invalid or protected path.".into());
    }
    let mut path = root.to_owned();
    for part in name.split('/') {
        path.push(part);
        match fs::symlink_metadata(&path) {
            Ok(m) if snapshot::linked(&m) => return Err("Links are excluded.".into()),
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(path)
}

fn clean_path(raw: &str) -> &str {
    let trimmed = raw.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        trimmed[1..trimmed.len() - 1].trim()
    } else {
        trimmed
    }
}

fn create(parent: &str, name: &str) -> Result<String, String> {
    let name = name.trim();
    if !snapshot::allowed(name) || snapshot::blocked_dir_name(name) || name.len() > 100 {
        return Err("Choose a new folder name without separators.".into());
    }
    let path = target(&snapshot::parent_root(clean_path(parent))?, name)?;
    fs::create_dir(&path).map_err(|e| e.to_string())?;
    let canonical = snapshot::root(&path.to_string_lossy())?;
    Ok(canonical.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_project(parent: String, name: String) -> Result<String, String> {
    create(&parent, &name)
}

impl Projects {
    fn room<T>(
        &self,
        id: &str,
        path: &Path,
        f: impl FnOnce(&mut Room) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut rooms = self.0.lock().map_err(|_| "Project busy")?;
        let room = rooms.entry(id.to_owned()).or_insert_with(|| Room {
            path: path.to_owned(),
            approved: false,
            pending: BTreeMap::new(),
            applied: vec![],
        });
        if room.path != path {
            return Err("Open a separate room for this project.".into());
        }
        f(room)
    }
    pub fn check(&self, id: &str, path: &Path) -> Result<(), String> {
        self.room(id, path, |room| {
            if !room.approved {
                return Err(
                    "Open Project and allow access to a filtered copy for this room.".into(),
                );
            }
            if !room.pending.is_empty() {
                return Err("Review or discard the previous proposal in Project first.".into());
            }
            Ok(())
        })
    }

    pub fn propose(
        &self,
        id: &str,
        path: &Path,
        before: Files,
        after: Files,
    ) -> Result<usize, String> {
        let mut pending = BTreeMap::new();
        let mut bytes = 0;
        for (name, text) in after {
            if before.get(&name) == Some(&text) {
                continue;
            }
            let dest = target(path, &name)?;
            if !before.contains_key(&name) && dest.try_exists().map_err(|e| e.to_string())? {
                return Err("A proposed file already exists outside the filtered set.".into());
            }
            let original = before.get(&name).cloned();
            bytes += text.len() + original.as_ref().map_or(0, String::len);
            if pending.len() >= 50 || bytes > 2 * 1024 * 1024 {
                return Err("Proposal too large. Request fewer edits.".into());
            }
            pending.insert(
                name,
                Edit {
                    id: NEXT.fetch_add(1, Ordering::Relaxed),
                    before: original,
                    after: text,
                },
            );
        }
        self.room(id, path, |room| {
            if !room.approved || !room.pending.is_empty() {
                return Err("The room changed while working. No files were applied.".into());
            }
            room.pending = pending;
            Ok(room.pending.len())
        })
    }
    fn resolve(
        &self,
        id: &str,
        path: &Path,
        name: &str,
        revision: u64,
        apply: bool,
    ) -> Result<(), String> {
        self.room(id, path, |room| {
            let edit = room
                .pending
                .get(name)
                .filter(|e| e.id == revision)
                .ok_or("Stale review. Refresh Project.")?;
            if apply {
                let dest = target(path, name)?;
                let parent = dest.parent().ok_or("No parent")?;
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                if target(path, name)? != dest
                    || !dunce::canonicalize(parent)
                        .map_err(|e| e.to_string())?
                        .starts_with(path)
                {
                    return Err("Folder changed.".into());
                }
                let mut temp =
                    tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
                temp.write_all(edit.after.as_bytes())
                    .map_err(|e| e.to_string())?;
                temp.as_file().sync_all().map_err(|e| e.to_string())?;
                if let Some(expected) = &edit.before {
                    if fs::read_to_string(&dest).as_ref().ok() != Some(expected) {
                        return Err("File changed on disk. Discard this edit and run again.".into());
                    }
                    fs::set_permissions(
                        temp.path(),
                        fs::metadata(&dest)
                            .map_err(|e| e.to_string())?
                            .permissions(),
                    )
                    .map_err(|e| e.to_string())?;
                    temp.persist(&dest).map_err(|e| e.to_string())?;
                } else {
                    if dest.try_exists().map_err(|e| e.to_string())? {
                        return Err(
                            "File already exists on disk. Discard this edit and run again.".into(),
                        );
                    }
                    temp.persist_noclobber(&dest).map_err(|e| e.to_string())?;
                }
                if !room.applied.iter().any(|n| n == name) {
                    room.applied.push(name.to_owned());
                }
            }
            room.pending.remove(name);
            Ok(())
        })
    }
}

#[tauri::command]
pub async fn project_details(
    state: State<'_, Projects>,
    room: String,
    path: String,
    approve: bool,
) -> Result<Details, String> {
    let p = snapshot::root(&path)?;
    let dir = p.clone();
    let files =
        tokio::task::spawn_blocking(move || snapshot::scan(&dir).map(|m| m.into_keys().collect()))
            .await
            .map_err(|e| e.to_string())??;
    state.room(&room, &p, |r| {
        if approve {
            r.approved = true;
        }
        let reviews = r
            .pending
            .iter()
            .map(|(name, e)| Review {
                id: e.id,
                name: name.clone(),
                diff: similar::TextDiff::from_lines(e.before.as_deref().unwrap_or(""), &e.after)
                    .unified_diff()
                    .header(
                        if e.before.is_none() {
                            "/dev/null"
                        } else {
                            name
                        },
                        name,
                    )
                    .to_string(),
            })
            .collect();
        Ok(Details {
            path: p.to_string_lossy().into_owned(),
            files,
            approved: r.approved,
            reviews,
            applied: r.applied.clone(),
            git: p.ancestors().any(|d| d.join(".git").exists()),
        })
    })
}
#[tauri::command]
pub fn review_project_edit(
    state: State<'_, Projects>,
    room: String,
    path: String,
    name: String,
    revision: u64,
    apply: bool,
) -> Result<(), String> {
    state.resolve(&room, &snapshot::root(&path)?, &name, revision, apply)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protects_roots_and_excludes_links_and_secrets() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        for name in [
            "../private",
            "/outside",
            "C:\\outside",
            "a/../b",
            "a//b",
            "x:stream",
            ".git/config",
            "id_rsa",
            ".env",
            "a/secret.txt",
        ] {
            assert!(target(dir, name).is_err(), "{name}");
        }
        assert!(snapshot::root("relative").is_err());
        assert!(snapshot::root(dir.ancestors().last().unwrap().to_str().unwrap()).is_err());
        let s = dir.to_str().unwrap();
        assert!(create(s, "../test").is_err());
        let new = create(s, "Demo α").unwrap();
        assert!(Path::new(&new).is_dir());
        assert!(create(s, "Demo α").is_err());
    }
    #[test]
    fn guards_cross_room_stale_and_externally_changed_files() {
        let tmp = tempfile::tempdir().unwrap();
        let p = dunce::canonicalize(tmp.path()).unwrap();
        let projects = Projects::default();
        assert!(projects.check("a", &p).is_err());
        projects
            .room("a", &p, |r| {
                r.approved = true;
                Ok(())
            })
            .unwrap();
        assert!(projects.check("a", &p.join("other")).is_err());
        let after = Files::from([("a.txt".into(), "alpha".into())]);
        projects
            .propose("a", &p, Files::new(), after.clone())
            .unwrap();
        let rev = projects
            .room("a", &p, |r| Ok(r.pending["a.txt"].id))
            .unwrap();
        assert!(projects.resolve("b", &p, "a.txt", rev, true).is_err());
        assert!(projects.resolve("a", &p, "a.txt", rev + 1, true).is_err());
        assert!(!p.join("a.txt").exists());
        projects.resolve("a", &p, "a.txt", rev, true).unwrap();
        let f = p.join("a.txt");
        assert_eq!(fs::read_to_string(&f).unwrap(), "alpha");
        projects
            .propose(
                "a",
                &p,
                after,
                Files::from([("a.txt".into(), "edit".into())]),
            )
            .unwrap();
        let rev = projects
            .room("a", &p, |r| Ok(r.pending["a.txt"].id))
            .unwrap();
        fs::write(&f, "user edit").unwrap();
        assert!(projects.resolve("a", &p, "a.txt", rev, true).is_err());
        projects.resolve("a", &p, "a.txt", rev, false).unwrap();
        assert_eq!(fs::read_to_string(f).unwrap(), "user edit");
    }

    #[test]
    fn per_file_apply_discard_nested_create_no_delete_and_quotes() {
        let tmp = tempfile::tempdir().unwrap();
        let base = dunce::canonicalize(tmp.path()).unwrap();
        let quoted = format!("\"{}\"", base.display());
        assert_eq!(open_project(quoted.clone()).unwrap(), base.to_string_lossy());
        assert!(create(&quoted, "Windows").is_err());
        assert!(create(&quoted, "CON").is_err());
        assert!(create(&quoted, "COM1.txt").is_err());
        let proj_str = create(&quoted, "non-git-app").unwrap();
        let proj = PathBuf::from(&proj_str);
        fs::write(proj.join("keep.txt"), "stay").unwrap();
        fs::write(proj.join("calc.js"), "export const add = (a, b) => a - b;\n").unwrap();

        let projects = Projects::default();
        projects
            .room("room1", &proj, |r| {
                r.approved = true;
                Ok(())
            })
            .unwrap();

        let before = snapshot::scan(&proj).unwrap();
        // Simulate draft removing keep.txt, editing calc.js, adding nested/new.txt and skip.txt
        let mut after = before.clone();
        after.remove("keep.txt");
        after.insert("calc.js".into(), "export const add = (a, b) => a + b;\n".into());
        after.insert("nested/new.txt".into(), "created".into());
        after.insert("skip.txt".into(), "discard me".into());
        after.insert("conflict.txt".into(), "new file".into());

        let count = projects.propose("room1", &proj, before, after).unwrap();
        assert_eq!(count, 4);
        // Pending proposals block a new run until reviewed
        assert!(projects.check("room1", &proj).is_err());

        let revs: HashMap<String, u64> = projects
            .room("room1", &proj, |r| {
                Ok(r.pending.iter().map(|(k, v)| (k.clone(), v.id)).collect())
            })
            .unwrap();

        // Apply calc.js and nested/new.txt; discard skip.txt
        projects.resolve("room1", &proj, "calc.js", revs["calc.js"], true).unwrap();
        projects
            .resolve("room1", &proj, "nested/new.txt", revs["nested/new.txt"], true)
            .unwrap();
        projects.resolve("room1", &proj, "skip.txt", revs["skip.txt"], false).unwrap();

        // External file creation blocks applying new file proposal
        fs::write(proj.join("conflict.txt"), "external").unwrap();
        assert!(projects
            .resolve("room1", &proj, "conflict.txt", revs["conflict.txt"], true)
            .is_err());
        assert_eq!(fs::read_to_string(proj.join("conflict.txt")).unwrap(), "external");
        projects
            .resolve("room1", &proj, "conflict.txt", revs["conflict.txt"], false)
            .unwrap();

        // All resolved -> next run is allowed; keep.txt was never deleted
        assert!(projects.check("room1", &proj).is_ok());
        assert_eq!(fs::read_to_string(proj.join("keep.txt")).unwrap(), "stay");
        assert_eq!(
            fs::read_to_string(proj.join("calc.js")).unwrap(),
            "export const add = (a, b) => a + b;\n"
        );
        assert_eq!(fs::read_to_string(proj.join("nested/new.txt")).unwrap(), "created");
        assert!(!proj.join("skip.txt").exists());
    }

    #[test]
    fn allows_userprofile_as_parent_for_new_folder_only() {
        if let Some(home) = std::env::var_os("USERPROFILE") {
            let home_str = home.to_string_lossy().to_string();
            assert!(snapshot::root(&home_str).is_err());
            assert!(snapshot::parent_root(&home_str).is_ok());
        }
    }
}

#[tauri::command]
pub fn open_project(path: String) -> Result<String, String> {
    Ok(snapshot::root(clean_path(&path))?.to_string_lossy().to_string())
}
