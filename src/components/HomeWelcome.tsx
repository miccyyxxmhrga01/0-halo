import { ArrowRight, ArrowUp, Globe, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useHaloStore } from '../store/useHaloStore';
import type { AccountUsageInfo, BrandIcon, UsageMeter } from '../types/halo';
import { AILogo } from './AILogo';
import { GlowField } from './GlowField';
import { HaloOrb } from './HaloOrb';

const ACCOUNT_ORDER = ['agy', 'claude', 'codex', 'gemini'] as const;

const ACCOUNT_META: Record<
  string,
  { brand: BrandIcon; shortName: string; color: string }
> = {
  agy: { brand: 'agy', shortName: 'Agy', color: '#A78BFA' },
  claude: { brand: 'claude', shortName: 'Claude', color: '#D97757' },
  codex: { brand: 'codex', shortName: 'Codex', color: '#10A37F' },
  gemini: { brand: 'gemini', shortName: 'Gemini', color: '#4E8CFF' },
};

function getGreeting(name: string): string {
  const hour = new Date().getHours();
  const period =
    hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening';
  const cleanName = name.trim();
  return cleanName ? `${period}, ${cleanName}.` : `${period}.`;
}

function getMeterColor(percent: number): string {
  if (percent >= 50) return '#10B981';
  if (percent >= 20) return '#F59E0B';
  return '#EF4444';
}

function formatCompactMeterLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('5h') || lower.includes('5-hour') || lower.includes('5 hour')) {
    return '5h';
  }
  if (lower.includes('week') || lower.includes('7d')) {
    return 'wk';
  }
  if (lower.includes('day') || lower.includes('24h') || lower.includes('daily')) {
    return 'day';
  }
  const tokens = label.trim().split(/\s+/);
  return tokens[tokens.length - 1]?.slice(0, 6) ?? label.slice(0, 6);
}

function formatMetersSummary(meters: UsageMeter[]): string {
  return meters
    .filter((m): m is UsageMeter & { remainingPercent: number } => m.remainingPercent !== null)
    .slice(0, 2)
    .map((m) => `${Math.round(m.remainingPercent)}% ${formatCompactMeterLabel(m.label)}`)
    .join(' · ');
}

function isWarningNote(note: string): boolean {
  const lower = note.toLowerCase();
  return lower.includes('depleted') || lower.includes('limit') || lower.includes('exhaust');
}

export function HomeWelcome() {
  const displayName = useHaloStore((s) => s.generalPrefs.displayName);
  const roleConfigs = useHaloStore((s) => s.roleConfigs);
  const leadAi = useHaloStore((s) => s.leadAi);
  const wireMode = useHaloStore((s) => s.wireMode);
  const sidebarOpen = useHaloStore((s) => s.sidebarOpen);
  const startConversationWithPrompt = useHaloStore((s) => s.startConversationWithPrompt);
  const openCanvasDirect = useHaloStore((s) => s.openCanvasDirect);
  const openOutputBrowser = useHaloStore((s) => s.openOutputBrowser);
  const reducedMotion = useHaloStore((s) => s.generalPrefs.reducedMotion);

  const accountsUsage = useHaloStore((s) => s.accountsUsage);
  const loadingAccounts = useHaloStore((s) => s.loadingAccounts);
  const refreshAccountsUsage = useHaloStore((s) => s.refreshAccountsUsage);
  const launchProviderLogin = useHaloStore((s) => s.launchProviderLogin);

  const [prompt, setPrompt] = useState('');
  const [selectedAi, setSelectedAi] = useState<string>(leadAi);
  const [loginHint, setLoginHint] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const requestedInitialRef = useRef(false);

  useEffect(() => {
    if (requestedInitialRef.current) return;
    requestedInitialRef.current = true;
    if (accountsUsage.length === 0 && !loadingAccounts) {
      void refreshAccountsUsage();
    }
  }, [accountsUsage.length, loadingAccounts, refreshAccountsUsage]);

  useEffect(() => {
    if (!loginHint) return;
    const onFocus = () => {
      void refreshAccountsUsage();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loginHint, refreshAccountsUsage]);

  const aiList = Object.values(roleConfigs).slice(0, 6);
  const activeTarget = roleConfigs[selectedAi] ? selectedAi : leadAi;
  const activeCfg = roleConfigs[activeTarget];

  const orderedAccounts: AccountUsageInfo[] = ACCOUNT_ORDER.map((id) =>
    accountsUsage.find((a) => a.id === id)
  ).filter((a): a is AccountUsageInfo => Boolean(a));
  const displayAccounts = orderedAccounts.length > 0 ? orderedAccounts : accountsUsage;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text) return;
    setPrompt('');
    void startConversationWithPrompt(text, activeTarget);
  };

  const handleSignIn = async (providerId: string) => {
    setLoginError(null);
    setLaunchingId(providerId);
    try {
      await launchProviderLogin(providerId);
      setLoginHint('Finish sign-in in your browser — 0 - Halo refreshes when you return.');
    } catch (err) {
      setLoginHint(null);
      setLoginError(err instanceof Error ? err.message : 'Could not open sign-in window.');
    } finally {
      setLaunchingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 flex overflow-y-auto px-6 py-5"
      style={{
        backgroundColor: 'var(--halo-bg)',
        backgroundImage: 'var(--halo-vignette)',
        paddingLeft: sidebarOpen ? 264 : 24,
        transition: 'padding-left 220ms var(--ease-out)',
      }}
    >
      <div className="my-auto mx-auto flex w-full max-w-[640px] flex-col items-center text-center">
        {/* Animated frosted glass orbital orb */}
        <div className="halo-stagger halo-stagger-1 -mt-2 mb-1">
          <div className={!reducedMotion ? 'halo-orb-float' : undefined}>
            <HaloOrb size={140} animated={!reducedMotion} />
          </div>
        </div>

        {/* Crisp time-of-day greeting */}
        <div className="halo-stagger halo-stagger-2">
          <h1
            className="m-0 text-3xl font-medium tracking-tight sm:text-[32px]"
            style={{ color: 'var(--halo-text-strong)' }}
          >
            {getGreeting(displayName)}
          </h1>
          <p
            className="mt-1 mb-5 text-lg font-normal tracking-tight sm:text-[22px]"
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
                className="w-full resize-none bg-transparent px-2 py-1 text-sm leading-relaxed focus:outline-none"
                style={{ color: 'var(--halo-text-strong)' }}
              />

              <div
                className="mt-2 flex items-center justify-between gap-2 pt-2"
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

        {/* Compact AI Plans & Usage strip */}
        <section className="halo-stagger halo-stagger-4 mt-4 w-full text-left">
          <div className="mb-1.5 flex items-center justify-between px-0.5">
            <span
              className="text-[11px] font-medium tracking-wide"
              style={{ color: 'var(--halo-muted)' }}
            >
              AI Plans &amp; Usage
            </span>
            <button
              type="button"
              onClick={() => void refreshAccountsUsage()}
              disabled={loadingAccounts}
              title="Refresh plans and usage"
              aria-label="Refresh plans and usage"
              className="halo-press flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/6 disabled:opacity-50"
              style={{ color: 'var(--halo-muted)' }}
            >
              <RefreshCw
                className={`h-3 w-3 ${
                  loadingAccounts && !reducedMotion ? 'animate-spin' : ''
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {loadingAccounts && displayAccounts.length === 0
              ? ACCOUNT_ORDER.map((id) => (
                  <div
                    key={id}
                    className="halo-glass h-[92px] rounded-xl p-2.5"
                    style={{ opacity: 0.7 }}
                  >
                    <div
                      className="h-3.5 w-14 rounded"
                      style={{ background: 'var(--halo-chip-active-bg)' }}
                    />
                    <div
                      className="mt-2.5 h-2.5 w-20 rounded"
                      style={{ background: 'var(--halo-chip-bg)' }}
                    />
                    <div
                      className="mt-3 h-1.5 w-full rounded-full"
                      style={{ background: 'var(--halo-chip-bg)' }}
                    />
                  </div>
                ))
              : displayAccounts.map((acct) => {
                  const meta = ACCOUNT_META[acct.id] ?? {
                    brand: 'custom' as BrandIcon,
                    shortName: acct.name,
                    color: '#64748B',
                  };
                  const isSelected = acct.loggedIn && activeTarget === acct.id;
                  const percentMeters = acct.meters.filter(
                    (m): m is UsageMeter & { remainingPercent: number } =>
                      m.remainingPercent !== null
                  );
                  const primaryPercent = percentMeters[0]?.remainingPercent ?? null;
                  const metersText = formatMetersSummary(acct.meters);
                  const barWidth =
                    primaryPercent === null
                      ? 0
                      : Math.max(primaryPercent > 0 ? 3 : 0, Math.min(100, primaryPercent));
                  const barColor =
                    primaryPercent === null ? '#10B981' : getMeterColor(primaryPercent);
                  const offlineLabel =
                    acct.statusNote &&
                    acct.statusNote.toLowerCase().includes('desktop app')
                      ? acct.statusNote
                      : 'Not installed';

                  const cardContent = (
                    <>
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <AILogo brand={meta.brand} size={13} color={meta.color} />
                          <span
                            className="truncate text-[12px] font-medium"
                            style={{ color: 'var(--halo-text-strong)' }}
                          >
                            {meta.shortName}
                          </span>
                        </div>
                        {acct.loggedIn && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ background: '#10B981' }}
                            title="Signed in"
                          />
                        )}
                      </div>

                      <div className="mt-1.5 min-h-[18px]">
                        {acct.loggedIn ? (
                          <div
                            className="truncate text-[10px] font-medium"
                            style={{ color: 'var(--halo-text)' }}
                          >
                            {acct.planLabel}
                          </div>
                        ) : acct.installed ? (
                          <button
                            type="button"
                            disabled={launchingId === acct.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleSignIn(acct.id);
                            }}
                            className="halo-press halo-cyan-pill rounded-full px-2 py-0.5 text-[10px] font-medium disabled:opacity-60"
                          >
                            {launchingId === acct.id ? 'Opening...' : 'Sign in'}
                          </button>
                        ) : (
                          <div
                            className="truncate text-[10px]"
                            style={{ color: 'var(--halo-subtle)' }}
                          >
                            {offlineLabel}
                          </div>
                        )}
                      </div>

                      <div className="mt-2 min-h-[22px]">
                        {primaryPercent !== null ? (
                          <>
                            <div
                              className="h-1 w-full overflow-hidden rounded-full"
                              style={{ background: 'var(--halo-chip-active-bg)' }}
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${barWidth}%`,
                                  background: barColor,
                                  transition: reducedMotion
                                    ? undefined
                                    : 'width 260ms var(--ease-out)',
                                }}
                              />
                            </div>
                            <div
                              className="mt-1 truncate text-[10px]"
                              style={{ color: 'var(--halo-muted)' }}
                            >
                              {metersText}
                            </div>
                          </>
                        ) : acct.statusNote && acct.installed ? (
                          <div
                            className="truncate text-[10px]"
                            style={{
                              color: isWarningNote(acct.statusNote)
                                ? '#F59E0B'
                                : 'var(--halo-muted)',
                            }}
                            title={acct.statusNote}
                          >
                            {acct.statusNote}
                          </div>
                        ) : (
                          <div className="h-[1px]" />
                        )}
                      </div>

                      <div
                        className="mt-1.5 flex items-center justify-between text-[10px]"
                        style={{ color: 'var(--halo-subtle)' }}
                      >
                        <span className="truncate">
                          {acct.runsToday} today · {acct.runsWeek} wk
                        </span>
                      </div>
                    </>
                  );

                  const sharedStyle: React.CSSProperties = {
                    borderColor: isSelected ? meta.color : 'var(--halo-border)',
                    boxShadow: isSelected
                      ? `0 0 0 1px ${meta.color}55, var(--halo-shadow-float)`
                      : 'var(--halo-shadow-float)',
                  };

                  if (acct.loggedIn) {
                    return (
                      <button
                        key={acct.id}
                        type="button"
                        onClick={() => setSelectedAi(acct.id)}
                        title={acct.accountHint ?? `Use ${meta.shortName}`}
                        className="halo-glass halo-press halo-card-lift flex w-full flex-col justify-between rounded-xl p-2.5 text-left"
                        style={sharedStyle}
                      >
                        {cardContent}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={acct.id}
                      title={acct.accountHint ?? undefined}
                      className="halo-glass flex flex-col justify-between rounded-xl p-2.5 text-left"
                      style={sharedStyle}
                    >
                      {cardContent}
                    </div>
                  );
                })}
          </div>

          {(loginHint || loginError) && (
            <p
              className="mt-2 mb-0 text-center text-[11px]"
              style={{ color: loginError ? '#EF4444' : 'var(--halo-muted)' }}
            >
              {loginError ?? loginHint}
            </p>
          )}
        </section>

        {/* Quiet bottom links */}
        <div className="halo-stagger halo-stagger-4 mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={openCanvasDirect}
            className="halo-press halo-arrow-nudge flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium hover:bg-white/6"
            style={{ color: 'var(--halo-muted)' }}
          >
            <span>Open empty canvas</span>
            <ArrowRight className="halo-nudge-right h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => openOutputBrowser()}
            className="halo-press halo-btn-ghost flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Open Browser</span>
          </button>
        </div>
      </div>
    </div>
  );
}
