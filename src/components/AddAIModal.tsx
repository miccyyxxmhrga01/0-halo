import { X } from 'lucide-react';
import { useState } from 'react';
import { ALL_STRENGTHS, useHaloStore } from '../store/useHaloStore';
import type { ApiProviderKind, BrandIcon, ConnectionKind, StrengthTag } from '../types/halo';
import { AILogo } from './AILogo';

const COLOR_PRESETS = ['#10A37F', '#4E8CFF', '#D97757', '#A78BFA', '#22D3EE', '#F59E0B', '#EC4899'];

const BRAND_PRESETS: { id: BrandIcon; label: string }[] = [
  { id: 'custom', label: 'Custom' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'claude', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'codex', label: 'Codex' },
  { id: 'agy', label: 'Agy' },
];

export function AddAIModal() {
  const open = useHaloStore((s) => s.addAiOpen);
  const setAddAiOpen = useHaloStore((s) => s.setAddAiOpen);
  const addCustomAI = useHaloStore((s) => s.addCustomAI);

  const [name, setName] = useState('');
  const [connectionKind, setConnectionKind] = useState<ConnectionKind>('api');
  const [brand, setBrand] = useState<BrandIcon>('custom');
  const [color, setColor] = useState('#22D3EE');
  const [cliCommand, setCliCommand] = useState('ollama run llama3.2');
  const [apiProvider, setApiProvider] = useState<ApiProviderKind>('openai_compat');
  const [apiBaseUrl, setApiBaseUrl] = useState('http://localhost:11434/v1');
  const [model, setModel] = useState('llama3.2');
  const [apiKey, setApiKey] = useState('');
  const [appUrl, setAppUrl] = useState('https://chatgpt.com');
  const [strengths, setStrengths] = useState<StrengthTag[]>(['Research']);

  if (!open) return null;

  const toggleTag = (tag: StrengthTag) => {
    setStrengths((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addCustomAI({
      name,
      color,
      brand,
      connectionKind,
      cliCommand: connectionKind === 'cli' ? cliCommand : undefined,
      apiProvider: connectionKind === 'api' ? apiProvider : undefined,
      apiBaseUrl: connectionKind === 'api' ? apiBaseUrl : undefined,
      model: connectionKind === 'api' ? model : undefined,
      apiKey: connectionKind === 'api' ? apiKey : undefined,
      appUrl: connectionKind === 'app' ? appUrl : undefined,
      strengths,
    });
    setName('');
    setApiKey('');
  };

  return (
    <div
      className="halo-backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-sm"
      style={{ background: 'var(--halo-overlay)' }}
    >
      <form
        onSubmit={handleSubmit}
        className="halo-modal-enter flex w-[min(520px,92vw)] flex-col overflow-hidden rounded-2xl shadow-2xl"
        style={{
          background: 'var(--halo-panel-solid)',
          border: '1px solid var(--halo-border-strong)',
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--halo-border)' }}
        >
          <div className="flex items-center gap-2">
            <AILogo brand={brand} size={18} color={color} />
            <h2
              className="m-0 text-sm font-semibold"
              style={{ color: 'var(--halo-text-strong)' }}
            >
              Add Any AI
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setAddAiOpen(false)}
            className="halo-btn-ghost halo-press flex h-7 w-7 items-center justify-center rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Name */}
          <div>
            <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
              Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ollama Llama, DeepSeek, Perplexity, Grok"
              className="halo-input w-full rounded-lg px-3 py-2 text-xs"
            />
          </div>

          {/* Connection Type */}
          <div>
            <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
              How should 0 - Halo connect?
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'cli', label: 'Local CLI' },
                  { id: 'api', label: 'API / Ollama' },
                  { id: 'app', label: 'App / Web' },
                ] as { id: ConnectionKind; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConnectionKind(opt.id)}
                  className="halo-press rounded-lg px-2 py-2 font-medium"
                  style={{
                    background:
                      connectionKind === opt.id
                        ? 'var(--halo-chip-active-bg)'
                        : 'var(--halo-chip-bg)',
                    border:
                      connectionKind === opt.id
                        ? '1px solid var(--halo-border-strong)'
                        : '1px solid var(--halo-border)',
                    color:
                      connectionKind === opt.id
                        ? 'var(--halo-text-strong)'
                        : 'var(--halo-muted)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {connectionKind === 'cli' && (
            <div>
              <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
                CLI Command
              </label>
              <input
                type="text"
                value={cliCommand}
                onChange={(e) => setCliCommand(e.target.value)}
                placeholder="ollama run llama3.2"
                className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>
          )}

          {connectionKind === 'api' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
                    Type
                  </label>
                  <select
                    value={apiProvider}
                    onChange={(e) => setApiProvider(e.target.value as ApiProviderKind)}
                    className="halo-input w-full rounded-lg px-2.5 py-2 text-xs"
                  >
                    <option value="openai_compat">OpenAI-Compatible</option>
                    <option value="openai">OpenAI / ChatGPT</option>
                    <option value="anthropic">Anthropic / Claude</option>
                    <option value="gemini_api">Gemini API</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
                    Model
                  </label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="gpt-4o-mini / llama3.2"
                    className="halo-input w-full rounded-lg px-2.5 py-2 font-mono text-xs"
                  />
                </div>
              </div>
              {apiProvider === 'openai_compat' && (
                <div>
                  <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
                    Base URL
                  </label>
                  <input
                    type="text"
                    value={apiBaseUrl}
                    onChange={(e) => setApiBaseUrl(e.target.value)}
                    placeholder="http://localhost:11434/v1"
                    className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
                  API Key (optional for local Ollama)
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-..."
                  className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
          )}

          {connectionKind === 'app' && (
            <div>
              <label className="mb-1 block font-medium" style={{ color: 'var(--halo-text)' }}>
                Web or App URL
              </label>
              <input
                type="text"
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                placeholder="https://perplexity.ai"
                className="halo-input w-full rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>
          )}

          {/* Icon & Color */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-wrap gap-1.5">
              {BRAND_PRESETS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBrand(b.id)}
                  className="halo-press flex h-8 w-8 items-center justify-center rounded-lg"
                  title={b.label}
                  style={{
                    background:
                      brand === b.id ? 'var(--halo-chip-active-bg)' : 'var(--halo-chip-bg)',
                    border:
                      brand === b.id
                        ? '1px solid var(--halo-border-strong)'
                        : '1px solid var(--halo-border)',
                  }}
                >
                  <AILogo brand={b.id} size={16} color={color} />
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className="halo-press h-5 w-5 rounded-full"
                  style={{
                    backgroundColor: c,
                    outline: color === c ? '2px solid var(--halo-text-strong)' : 'none',
                    outlineOffset: 2,
                  }}
                />
              ))}
            </div>
          </div>

          {/* Strengths */}
          <div>
            <label className="mb-1.5 block font-medium" style={{ color: 'var(--halo-text)' }}>
              Best at
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_STRENGTHS.map((tag) => {
                const selected = strengths.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className="halo-press rounded-md px-2 py-1 text-[11px] font-medium"
                    style={{
                      background: selected
                        ? 'var(--halo-chip-active-bg)'
                        : 'var(--halo-chip-bg)',
                      border: selected
                        ? '1px solid var(--halo-border-strong)'
                        : '1px solid var(--halo-border)',
                      color: selected ? 'var(--halo-text-strong)' : 'var(--halo-muted)',
                    }}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div
          className="flex justify-end gap-2 px-5 py-3"
          style={{ borderTop: '1px solid var(--halo-border)' }}
        >
          <button
            type="button"
            onClick={() => setAddAiOpen(false)}
            className="halo-btn-ghost halo-press h-8 rounded-lg px-3.5 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="halo-cyan-pill halo-press h-8 rounded-lg px-4 text-xs font-semibold disabled:opacity-40"
          >
            Add to Canvas
          </button>
        </div>
      </form>
    </div>
  );
}
