import {
  Folder,
  FolderPlus,
  PanelLeft,
  PanelLeftClose,
  Pencil,
  Search,
  Settings,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { pickWorkspaceFolder } from '../lib/tauriBridge';
import { useHaloStore } from '../store/useHaloStore';
import type { Conversation } from '../types/halo';
import { HaloOrb } from './HaloOrb';

function folderLabel(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

export function Sidebar() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const sidebarOpen = useHaloStore((s) => s.sidebarOpen);
  const toggleSidebar = useHaloStore((s) => s.toggleSidebar);
  const conversations = useHaloStore((s) => s.conversations);
  const activeConversationId = useHaloStore((s) => s.activeConversationId);
  const newConversation = useHaloStore((s) => s.newConversation);
  const switchConversation = useHaloStore((s) => s.switchConversation);
  const renameConversation = useHaloStore((s) => s.renameConversation);
  const deleteConversation = useHaloStore((s) => s.deleteConversation);
  const showHomeOverlay = useHaloStore((s) => s.showHomeOverlay);
  const projects = useHaloStore((s) => s.projects);
  const addProjectFolder = useHaloStore((s) => s.addProjectFolder);
  const setSettingsOpen = useHaloStore((s) => s.setSettingsOpen);
  const reducedMotion = useHaloStore((s) => s.generalPrefs.reducedMotion);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredConvs = conversations.filter((c) =>
    normalizedQuery ? c.title.toLowerCase().includes(normalizedQuery) : true
  );

  const allProjects = Array.from(
    new Set([
      ...projects,
      ...conversations
        .map((c) => c.workspacePath)
        .filter((p): p is string => Boolean(p)),
    ])
  ).filter((p) =>
    normalizedQuery ? folderLabel(p).toLowerCase().includes(normalizedQuery) : true
  );

  const ungroupedRecents = filteredConvs.filter(
    (c) => !c.workspacePath || !allProjects.includes(c.workspacePath)
  );

  const handleAddProject = async () => {
    const selected = await pickWorkspaceFolder();
    if (selected) addProjectFolder(selected);
  };

  const beginRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitRename = () => {
    if (editingId && editingTitle.trim()) {
      renameConversation(editingId, editingTitle);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const renderChatRow = (conv: Conversation, compact = false) => {
    const active = conv.id === activeConversationId;
    const isEditing = editingId === conv.id;

    return (
      <div
        key={conv.id}
        className={`halo-row-shift group flex items-center justify-between rounded-lg px-2 py-1.5 ${
          compact ? 'text-[12px]' : 'text-[12.5px]'
        }`}
        style={{
          background: active ? 'var(--halo-chip-bg)' : 'transparent',
          color: active ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
        }}
      >
        {isEditing ? (
          <input
            type="text"
            autoFocus
            value={editingTitle}
            onChange={(e) => setEditingTitle(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setEditingId(null);
                setEditingTitle('');
              }
            }}
            className="halo-input min-w-0 flex-1 rounded px-1.5 py-0.5 text-xs"
          />
        ) : (
          <button
            type="button"
            onClick={() => switchConversation(conv.id)}
            onDoubleClick={() => beginRename(conv)}
            className="min-w-0 flex-1 text-left"
          >
            <span className="halo-fade-truncate block">{conv.title}</span>
          </button>
        )}

        {!isEditing && (
          <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
            <button
              type="button"
              onClick={() => beginRename(conv)}
              title="Rename chat"
              className="rounded p-0.5 hover:bg-white/10"
              style={{ color: 'var(--halo-muted)' }}
            >
              <Pencil className="h-3 w-3" />
            </button>
            {conversations.length > 1 && (
              <button
                type="button"
                onClick={() => deleteConversation(conv.id)}
                title="Delete chat"
                className="rounded p-0.5 text-red-400 hover:bg-red-500/15"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Reopen button smoothly fades in when drawer slides shut */}
      <button
        type="button"
        onClick={toggleSidebar}
        title="Open sidebar (Ctrl+B)"
        aria-hidden={sidebarOpen}
        tabIndex={sidebarOpen ? -1 : 0}
        className={`halo-glass halo-press fixed top-3.5 left-3.5 z-30 flex h-9 w-9 items-center justify-center rounded-xl ${
          sidebarOpen
            ? 'pointer-events-none scale-95 opacity-0'
            : 'pointer-events-auto scale-100 opacity-100'
        }`}
        style={{
          color: 'var(--halo-text)',
          transition: 'transform 180ms var(--ease-out), opacity 180ms ease',
        }}
      >
        <PanelLeft className="h-4 w-4" />
      </button>

      <aside
        data-halo-sidebar="true"
        aria-hidden={!sidebarOpen}
        className={`halo-glass halo-drawer fixed top-3 bottom-3 left-3 z-30 flex w-[240px] flex-col rounded-2xl p-2.5 ${
          sidebarOpen ? 'halo-drawer-open' : 'halo-drawer-closed'
        }`}
      >
      {/* Header: 0 - Halo orb + wordmark + search + collapse */}
      <div className="mb-3 flex items-center justify-between px-1.5 pt-0.5">
        <button
          type="button"
          onClick={showHomeOverlay}
          className="halo-press flex items-center gap-2 text-left"
          title="Back to home greeting"
        >
          <HaloOrb size={24} animated={!reducedMotion} />
          <span
            className="text-[14px] font-semibold tracking-tight"
            style={{ color: 'var(--halo-text-strong)' }}
          >
            0 - Halo
          </span>
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              if (searchOpen) setQuery('');
            }}
            title="Search chats"
            className="halo-press flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/7"
            style={{ color: 'var(--halo-muted)' }}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            title="Collapse sidebar (Ctrl+B)"
            className="halo-press flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/7"
            style={{ color: 'var(--halo-muted)' }}
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Inline search input */}
      {searchOpen && (
        <div className="halo-input halo-pop-top mb-2.5 flex items-center gap-2 rounded-xl px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search..."
            className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
            style={{ color: 'var(--halo-text-strong)' }}
          />
        </div>
      )}

      {/* Primary New chat action */}
      <button
        type="button"
        onClick={() => newConversation()}
        title="New chat (Ctrl+N)"
        className="halo-press mb-3 flex h-9 w-full items-center gap-2 rounded-xl px-3 text-[13px] font-medium"
        style={{
          background: 'var(--halo-chip-active-bg)',
          border: '1px solid var(--halo-border)',
          color: 'var(--halo-text-strong)',
        }}
      >
        <SquarePen className="h-3.5 w-3.5 shrink-0 opacity-85" />
        <span>New chat</span>
      </button>

      {/* Scrollable Projects & Recents */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-0.5 pb-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span
              className="text-[11px] font-medium"
              style={{ color: 'var(--halo-subtle)' }}
            >
              Projects
            </span>
            <button
              type="button"
              onClick={() => void handleAddProject()}
              title="Add project folder"
              className="halo-press rounded p-0.5 hover:bg-white/8"
              style={{ color: 'var(--halo-subtle)' }}
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {allProjects.length === 0 ? (
            <button
              type="button"
              onClick={() => void handleAddProject()}
              className="halo-press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/5"
              style={{ color: 'var(--halo-muted)' }}
            >
              <Folder className="h-3.5 w-3.5 opacity-60" />
              <span>Add folder</span>
            </button>
          ) : (
            <div className="space-y-1.5">
              {allProjects.map((proj) => {
                const chats = filteredConvs.filter((c) => c.workspacePath === proj);
                return (
                  <div key={proj}>
                    <button
                      type="button"
                      onClick={() => newConversation(proj)}
                      title={`${proj} (click to start chat)`}
                      className="halo-press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] font-medium hover:bg-white/5"
                      style={{ color: 'var(--halo-text-strong)' }}
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="halo-fade-truncate">{folderLabel(proj)}</span>
                    </button>
                    {chats.length > 0 && (
                      <div className="mt-0.5 space-y-0.5 pl-5">
                        {chats.map((conv) => renderChatRow(conv, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 px-2">
            <span
              className="text-[11px] font-medium"
              style={{ color: 'var(--halo-subtle)' }}
            >
              Recents
            </span>
          </div>

          <div className="space-y-0.5">
            {(ungroupedRecents.length > 0 ? ungroupedRecents : filteredConvs).map((conv) =>
              renderChatRow(conv, false)
            )}
          </div>
        </div>
      </div>

      {/* Single clean Settings footer action */}
      <div
        className="mt-1 pt-2"
        style={{ borderTop: '1px solid var(--halo-border)' }}
      >
        <button
          type="button"
          onClick={() => setSettingsOpen(true, 'general')}
          title="Settings (Ctrl+,)"
          className="halo-press flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-[13px] font-medium hover:bg-white/6"
          style={{ color: 'var(--halo-text)' }}
        >
          <Settings className="h-4 w-4 opacity-75" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
    </>
  );
}
