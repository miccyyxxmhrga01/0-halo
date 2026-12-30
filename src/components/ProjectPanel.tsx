import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { FolderOpen, FolderPlus, RefreshCw, X } from 'lucide-react';
import { useHaloStore } from '../store/useHaloStore';
import { pickWorkspaceFolder } from '../lib/tauriBridge';

type Review = { name: string; id: number; diff: string };
type Details = {
  path: string; files: string[]; reviews: Review[]; approved: boolean;
  git: boolean; applied: string[];
};
const action = 'halo-press flex items-center justify-center gap-2 rounded-lg border border-[var(--halo-border-strong)] px-3 py-2 font-medium hover:bg-[var(--halo-surface-hover)] disabled:opacity-40';
const primary = action + ' bg-[var(--halo-accent-cyan-bg)] text-[var(--halo-accent-cyan-text)]';
const field = 'min-w-0 flex-1 rounded-lg border border-[var(--halo-border)] bg-[var(--halo-input)] px-3 py-2 outline-none focus:border-[var(--halo-accent-cyan-text)]';

export function ProjectPanel() {
  const open = useHaloStore(s => s.projectOpen);
  const id = useHaloStore(s => s.activeConversationId);
  return open ? <ProjectDialog key={id} room={id} /> : null;
}

function ProjectDialog({ room }: { room: string }) {
  const path = useHaloStore(s => s.workspacePath);
  const pickerMode = useHaloStore(s => s.projectPickerMode);
  const busy = useHaloStore(s => !!s.teamProgress || !!Object.keys(s.runProgress).length);
  const show = useHaloStore(s => s.setProjectOpen);
  const changes = useHaloStore(s => path && s.scannedWorkspace === path ? s.workspaceChanges?.files : null);
  const [input, setInput] = useState('');
  const [name, setName] = useState('');
  const [data, setData] = useState<Details>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState('');
  const [create, setCreate] = useState(false);
  const [choose, setChoose] = useState(!path || pickerMode);
  const current = () => useHaloStore.getState().activeConversationId === room;
  const refresh = () => setReload(value => value + 1);
  const locked = busy || saving;

  useEffect(() => {
    if (pickerMode) {
      setChoose(true);
      useHaloStore.setState({ projectPickerMode: false });
    }
  }, [pickerMode]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') show(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [show]);

  useEffect(() => {
    if (!path || busy) return;
    let active = true;
    setError('');
    void useHaloStore.getState().refreshWorkspaceChanges();
    void invoke<Details>('project_details', {room, path, approve:false})
      .then(d => { if (active) setData(d); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [path, room, reload, busy]);

  async function perform(task: () => Promise<void>) {
    if (locked) return;
    setSaving(true);
    setError('');
    try { await task(); }
    catch (e) { setError(String(e)); }
    finally { setSaving(false); }
  }

  function attach() {
    void perform(async () => {
      const folder = create
        ? await invoke<string>('create_project',{parent:input.trim(), name})
        : await invoke<string>('open_project',{path:input.trim()});
      if (!current()) return;
      useHaloStore.getState().addProjectFolder(folder);
      setChoose(false);
      setInput('');
      setName('');
      setData(undefined);
      refresh();
    });
  }

  function approve() {
    void perform(async () => {
      await invoke<Details>('project_details', {room, path, approve:true});
      if (!current() || !path) return;
      useHaloStore.setState(s => ({approvedRooms:{...s.approvedRooms, [room]:path}}));
      show(false);
    });
  }

  function decide(edit: Review, apply: boolean) {
    void perform(async () => {
      await invoke('review_project_edit', { room, path, name:edit.name, revision:edit.id, apply });
      refresh();
    });
  }
  const matching = data?.files.filter(f => f.toLowerCase().includes(filter.toLowerCase())) ?? [];
  return <div className="fixed inset-0 z-[250] grid place-items-center bg-black/50 p-5 backdrop-blur-sm" onMouseDown={e => {
    if (e.target === e.currentTarget) show(false);
  }}>
    <section role="dialog" aria-modal="true" aria-label="Local project"
      className="max-h-[90vh] w-full max-w-[660px] space-y-4 overflow-auto rounded-2xl border border-[var(--halo-border)] bg-[var(--halo-panel-solid)] p-5 text-[13px] shadow-2xl">
      <header className="flex items-center gap-2">
        <FolderOpen size={18} className="text-[var(--halo-accent-cyan-text)]"/>
        <h2 className="mr-auto text-base font-semibold">Local project</h2>
        {path && <button type="button" className={action} disabled={locked} onClick={() => setChoose(v => !v)}>{choose ? 'Back' : 'Switch folder'}</button>}
        <button type="button" className={action} aria-label="Close project panel" onClick={() => show(false)}><X size={16}/></button>
      </header>
      {error && <p role="alert" className="break-words text-red-400">{error}</p>}
      {busy && <p>Finish the current run before switching or reviewing edits.</p>}
      {choose ? <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        if (!locked && input.trim() && (!create || name.trim())) attach();
      }}>
        <div className="flex gap-2">
          <button type="button" className={create ? action : primary} onClick={() => setCreate(false)}><FolderOpen size={15}/>Open existing</button>
          <button type="button" className={create ? primary : action} onClick={() => setCreate(true)}><FolderPlus size={15}/>New folder</button>
        </div>
        <div className="flex gap-2">
          <input aria-label="Folder path" className={field} placeholder={create ? 'Parent folder path' : 'Local folder path'} value={input} onChange={e => setInput(e.target.value)}/>
          <button type="button" className={action} disabled={locked} onClick={() => void perform(async () => {
            const selected = await pickWorkspaceFolder();
            if (selected) setInput(selected);
          })}>Browse…</button>
        </div>
        {create && <div className="flex"><input aria-label="New folder name" className={field} value={name} placeholder="Project name" onChange={e => setName(e.target.value)}/></div>}
        <p className="text-[var(--halo-muted)]">Opens the matching room or starts a separate one. Only choose a trusted project.</p>
        <button type="submit" className={primary} disabled={locked || !input.trim() || (create && !name.trim())}>{create ? 'Create and open' : 'Open folder'}</button>
      </form> : <>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1"><div className="break-all font-mono text-xs">{path}</div>
            {data && <p className="mt-1 text-[var(--halo-muted)]">{data.git ? 'Git repository' : 'Local folder'} · {data.files.length} text files · {data.approved ? 'Copy access enabled' : 'Access off'}</p>}
          </div>
          <button aria-label="Refresh project" disabled={locked} className={action} onClick={refresh}><RefreshCw size={15}/></button>
        </div>
        {data && <>
          {data.reviews.length > 0 && <section className="space-y-3">
            <h3 className="font-semibold">{data.reviews.length} pending · review before quitting</h3>
            {data.reviews.map(edit => <div key={edit.id} className="space-y-2">
              <div className="flex items-center gap-2">
                <strong className="mr-auto break-all">{edit.name}</strong>
                <button className={action} disabled={locked} onClick={() => decide(edit,false)}>Discard</button>
                <button className={primary} disabled={locked} onClick={() => decide(edit,true)}>Apply file</button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg bg-[var(--halo-input)] p-3 text-xs">{edit.diff.split('\n').map((line,i) =>
                <div key={i} className={line.startsWith('+') ? 'text-teal-500' : line.startsWith('-') ? 'text-red-400' : ''}>{line || ' '}</div>)}</pre>
            </div>)}
          </section>}
          <div className="rounded-xl border border-[var(--halo-border)] p-3">
            <div className="flex items-center gap-3"><strong>Files in copy</strong><input className={field} aria-label="Filter project files" placeholder="Filter files" value={filter} onChange={e => setFilter(e.target.value)}/></div>
            <div className="mt-2 max-h-36 overflow-auto break-all font-mono text-xs leading-6">
              {matching.slice(0,150).map(f => <div key={f}>{f}</div>)}
              {!matching.length && (filter ? 'No match' : 'No eligible files yet')}
              {matching.length > 150 && <p>Showing 150 of {matching.length}. Filter to narrow the list.</p>}
            </div>
          </div>
          <div className="max-h-28 overflow-auto break-all">
            {data.git && <p>Git changes · {changes?.length ?? 0}</p>}
            {changes?.map(f => <div key={f.path} className="font-mono text-xs">{f.status} {f.path}</div>)}
            {data.applied.map(f => <div key={f}>Applied this session · {f}</div>)}
          </div>
          <p className="text-xs leading-5 text-[var(--halo-muted)]">Built-in CLIs may share copied files with their providers and run tests in private copies. Hidden files, common secrets, ignored files, links and large files are filtered. Check the list first. Provider permissions still apply. Only approved text edits reach this folder. No automatic deletion or publishing.</p>
          <button disabled={locked || !!data.reviews.length} className={primary} onClick={data.approved ? () => show(false) : approve}>
            {data.approved ? 'Return to room' : 'Allow copy access this session'}
          </button>
        </>}
      </>}
    </section>
  </div>;
}
