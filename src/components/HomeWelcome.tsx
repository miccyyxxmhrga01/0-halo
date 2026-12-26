import { ArrowRight, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { useHaloStore } from '../store/useHaloStore';
import { AILogo } from './AILogo';
import { GlowField } from './GlowField';
import { HaloOrb } from './HaloOrb';

function getGreeting(name: string): string {
  const hour = new Date().getHours();
  const period =
    hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
  const cleanName = name.trim();
  return cleanName ? `${period}, ${cleanName}.` : `${period}.`;
}

export function HomeWelcome() {
  const displayName = useHaloStore((s) => s.generalPrefs.displayName);
  const roleConfigs = useHaloStore((s) => s.roleConfigs);
  const leadAi = useHaloStore((s) => s.leadAi);
  const wireMode = useHaloStore((s) => s.wireMode);
  const sidebarOpen = useHaloStore((s) => s.sidebarOpen);
  const startConversationWithPrompt = useHaloStore((s) => s.startConversationWithPrompt);
  const openCanvasDirect = useHaloStore((s) => s.openCanvasDirect);
  const reducedMotion = useHaloStore((s) => s.generalPrefs.reducedMotion);

  const [prompt, setPrompt] = useState('');
  const [selectedAi, setSelectedAi] = useState<string>(leadAi);

  const aiList = Object.values(roleConfigs).slice(0, 6);
  const activeTarget = roleConfigs[selectedAi] ? selectedAi : leadAi;
  const activeCfg = roleConfigs[activeTarget];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text) return;
    setPrompt('');
    void startConversationWithPrompt(text, activeTarget);
  };

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center px-6 py-10"
      style={{
        background: 'var(--halo-vignette)',
        paddingLeft: sidebarOpen ? 264 : 24,
        transition: 'padding-left 220ms var(--ease-out)',
      }}
    >
      <div className="flex w-full max-w-[640px] flex-col items-center text-center">
        {/* Animated frosted glass orbital orb */}
        <div className="halo-stagger halo-stagger-1 -mt-3 mb-2">
          <div className={!reducedMotion ? 'halo-orb-float' : undefined}>
            <HaloOrb size={168} animated={!reducedMotion} />
          </div>
        </div>

        {/* Crisp time-of-day greeting */}
        <div className="halo-stagger halo-stagger-2">
          <h1
            className="m-0 text-3xl font-medium tracking-tight sm:text-[34px]"
            style={{ color: 'var(--halo-text-strong)' }}
          >
            {getGreeting(displayName)}
          </h1>
          <p
            className="mt-1.5 mb-8 text-xl font-normal tracking-tight sm:text-[25px]"
            style={{ color: 'var(--halo-muted)' }}
          >
            Can I help you with anything?
          </p>
        </div>

        {/* Elevated glass prompt composer with animated warm/cool glow */}
        <div className="halo-stagger halo-stagger-3 w-full">
          <GlowField variant="hero">
          <form onSubmit={handleSubmit} className="w-full p-3 text-left">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder={
                wireMode === 'auto'
                  ? `Ask ${activeCfg?.name ?? 'your AI team'} (routes work along the wires)...`
                  : `Start a prompt on ${activeCfg?.name ?? 'your AI'}...`
              }
              className="w-full resize-none bg-transparent px-2 py-1.5 text-sm leading-relaxed focus:outline-none"
              style={{ color: 'var(--halo-text-strong)' }}
            />

            <div
              className="mt-2 flex items-center justify-between gap-2 pt-2.5"
              style={{ borderTop: '1px solid var(--halo-border)' }}
            >
              {/* Compact AI logo picker */}
              <div className="flex flex-wrap items-center gap-1">
                {aiList.map((cfg) => {
                  const active = activeTarget === cfg.id;
                  return (
                    <button
                      key={cfg.id}
                      type="button"
                      onClick={() => setSelectedAi(cfg.id)}
                      title={cfg.name}
                      className="halo-press flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium"
                      style={{
                        background: active ? 'var(--halo-chip-active-bg)' : 'transparent',
                        border: active
                          ? '1px solid var(--halo-border-strong)'
                          : '1px solid transparent',
                        color: active ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                      }}
                    >
                      <AILogo brand={cfg.brand} size={13} color={cfg.color} />
                      {active && <span>{cfg.name}</span>}
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={!prompt.trim()}
                title="Send prompt"
                className="halo-press halo-arrow-nudge flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-35"
                style={{
                  background: prompt.trim()
                    ? 'linear-gradient(135deg, #FF7B54 0%, #9F67FF 55%, #4E8CFF 100%)'
                    : 'var(--halo-chip-active-bg)',
                  color: prompt.trim() ? '#FFFFFF' : 'var(--halo-muted)',
                }}
              >
                <ArrowUp className="halo-nudge-up h-4 w-4 stroke-[2.4]" />
              </button>
            </div>
          </form>
        </GlowField>
        </div>

        {/* Single quiet link straight to the live canvas */}
        <button
          type="button"
          onClick={openCanvasDirect}
          className="halo-stagger halo-stagger-4 halo-press halo-arrow-nudge mt-5 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium hover:bg-white/6"
          style={{ color: 'var(--halo-muted)' }}
        >
          <span>Open empty canvas</span>
          <ArrowRight className="halo-nudge-right h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
