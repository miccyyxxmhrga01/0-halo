import { Panel } from '@xyflow/react';
import { Link2, MessageSquarePlus, Plus, Unlink } from 'lucide-react';
import { useHaloStore } from '../../store/useHaloStore';
import { AILogo } from '../AILogo';

export function CanvasAIDock() {
  const roleConfigs = useHaloStore((s) => s.roleConfigs);
  const nodes = useHaloStore((s) => s.nodes);
  const leadAi = useHaloStore((s) => s.leadAi);
  const wireMode = useHaloStore((s) => s.wireMode);
  const defaultNewWindowTogether = useHaloStore((s) => s.defaultNewWindowTogether);
  const setDefaultNewWindowTogether = useHaloStore((s) => s.setDefaultNewWindowTogether);
  const spawnAIWindow = useHaloStore((s) => s.spawnAIWindow);
  const setAddAiOpen = useHaloStore((s) => s.setAddAiOpen);

  const aiList = Object.values(roleConfigs);

  const handleNewWindow = () => {
    const openProviders = new Set(
      nodes
        .filter((n) => n.type === 'aiCard')
        .map((n) => (n.type === 'aiCard' ? n.data.providerId : ''))
    );

    let chosenId = leadAi;
    if (defaultNewWindowTogether && openProviders.has(leadAi)) {
      const nextTeammate = aiList.find((cfg) => cfg.enabled && !openProviders.has(cfg.id));
      if (nextTeammate) {
        chosenId = nextTeammate.id;
      }
    }

    spawnAIWindow(chosenId, {
      connectedToWork: defaultNewWindowTogether,
    });
  };

  return (
    <Panel position="bottom-center" className="!mb-4">
      <div
        data-halo-dock="true"
        className="halo-glass halo-slide-up flex items-center gap-1 rounded-2xl p-1"
      >
        {/* Manual New Window button */}
        <button
          type="button"
          onClick={handleNewWindow}
          title={
            defaultNewWindowTogether
              ? 'Add a new conversation window wired Together with your team'
              : 'Add a new Separate side-chat window'
          }
          className="halo-btn-ghost halo-press flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[11.5px] font-medium whitespace-nowrap"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 opacity-85" />
          <span>New window</span>
        </button>

        <div
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ background: 'var(--halo-border-strong)' }}
        />

        {/* Default Together | Separate switch for new manual windows */}
        <div
          className="flex h-8 shrink-0 items-center rounded-xl p-0.5"
          style={{
            background: 'var(--halo-input)',
            border: '1px solid var(--halo-border)',
          }}
        >
          <button
            type="button"
            onClick={() => setDefaultNewWindowTogether(true)}
            title="New windows start wired Together with the team & shared Output"
            className={`halo-press flex h-6.5 items-center gap-1 rounded-[8px] px-2 text-[10.5px] font-medium whitespace-nowrap ${
              defaultNewWindowTogether ? 'halo-cyan-pill' : ''
            }`}
            style={
              !defaultNewWindowTogether
                ? { color: 'var(--halo-muted)' }
                : undefined
            }
          >
            <Link2 className="h-3 w-3" />
            <span>Together</span>
          </button>
          <button
            type="button"
            onClick={() => setDefaultNewWindowTogether(false)}
            title="New windows start Separate as independent side chats"
            className="halo-press flex h-6.5 items-center gap-1 rounded-[8px] px-2 text-[10.5px] font-medium whitespace-nowrap"
            style={{
              background: !defaultNewWindowTogether ? 'var(--halo-surface)' : 'transparent',
              color: !defaultNewWindowTogether ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
              boxShadow: !defaultNewWindowTogether ? '0 1px 2px rgba(0,0,0,0.2)' : 'none',
            }}
          >
            <Unlink className="h-3 w-3" />
            <span>Separate</span>
          </button>
        </div>

        <div
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ background: 'var(--halo-border-strong)' }}
        />

        {/* Quick-spawn icon buttons for each AI */}
        {aiList.map((cfg) => {
          const count = nodes.filter(
            (n) => n.type === 'aiCard' && n.data.providerId === cfg.id
          ).length;
          const isLead = wireMode === 'auto' && leadAi === cfg.id;

          return (
            <button
              key={cfg.id}
              type="button"
              onClick={() =>
                spawnAIWindow(cfg.id, {
                  connectedToWork: defaultNewWindowTogether,
                })
              }
              title={`Add ${cfg.name} window (${defaultNewWindowTogether ? 'Together' : 'Separate'})${
                count > 0 ? ` · ${count} open` : ''
              }`}
              className="halo-dock-icon relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl hover:bg-white/8"
              style={{
                background: count > 0 ? 'var(--halo-chip-bg)' : 'transparent',
                boxShadow: isLead ? `inset 0 0 0 1px ${cfg.color}55` : 'none',
              }}
            >
              <AILogo brand={cfg.brand} size={16} color={cfg.color} />
              {count > 0 && (
                <span
                  key={count}
                  className="halo-badge-pop absolute -top-0.5 -right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-1 text-[9px] font-semibold"
                  style={{
                    background: cfg.color,
                    color: '#0B0D12',
                  }}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}

        <div
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ background: 'var(--halo-border-strong)' }}
        />

        <button
          type="button"
          onClick={() => setAddAiOpen(true)}
          title="Add a custom AI provider"
          className="halo-press flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition hover:bg-white/8"
          style={{ color: 'var(--halo-muted)' }}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </Panel>
  );
}
