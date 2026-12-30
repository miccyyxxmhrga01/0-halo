import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ImageOff, X, ZoomIn } from 'lucide-react';
import { readLocalImage } from '../lib/tauriBridge';

const localImageCache = new Map<string, string>();

function isDirectUrl(src: string): boolean {
  return (
    src.startsWith('data:image/') ||
    src.startsWith('https://') ||
    src.startsWith('http://')
  );
}

function getFileName(src: string): string {
  const normalized = src.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function MediaImage({
  src,
  alt,
  compact = false,
}: {
  src: string;
  alt?: string;
  compact?: boolean;
}) {
  const direct = isDirectUrl(src);
  const cached = !direct ? localImageCache.get(src) : undefined;

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(
    direct ? src : (cached ?? null)
  );
  const [loading, setLoading] = useState<boolean>(!direct && !cached);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;

    if (isDirectUrl(src)) {
      setResolvedUrl(src);
      setLoading(false);
      setError(null);
      return;
    }

    const hit = localImageCache.get(src);
    if (hit) {
      setResolvedUrl(hit);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    setResolvedUrl(null);

    readLocalImage(src)
      .then((payload) => {
        localImageCache.set(src, payload.dataUrl);
        if (!cancelled) {
          setResolvedUrl(payload.dataUrl);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load image');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxOpen]);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(src);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be blocked
    }
  };

  const label = alt?.trim() || getFileName(src);

  if (loading) {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs ${
          compact ? 'max-h-44' : ''
        }`}
        style={{
          background: 'var(--halo-surface)',
          border: '1px solid var(--halo-border)',
          color: 'var(--halo-muted)',
        }}
      >
        <div
          className="h-3.5 w-3.5 animate-pulse rounded-full"
          style={{ background: 'var(--halo-border-strong)' }}
        />
        <span className="truncate">Loading {getFileName(src)}…</span>
      </div>
    );
  }

  if (error || !resolvedUrl) {
    return (
      <div
        className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
        style={{
          background: 'var(--halo-surface)',
          border: '1px solid var(--halo-border)',
          color: 'var(--halo-muted)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <ImageOff className="h-3.5 w-3.5 shrink-0 opacity-75" />
          <div className="min-w-0">
            <div className="truncate font-medium" style={{ color: 'var(--halo-text)' }}>
              {getFileName(src)}
            </div>
            <div className="truncate text-[10px] opacity-80" title={src}>
              {src}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="halo-press inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium"
          style={{
            background: 'var(--halo-chip-bg)',
            border: '1px solid var(--halo-border)',
            color: 'var(--halo-text)',
          }}
          title="Copy path"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy path
            </>
          )}
        </button>
      </div>
    );
  }

  return (
    <>
      <div
        className="group relative inline-block max-w-full overflow-hidden rounded-xl"
        style={{
          background: 'var(--halo-surface)',
          border: '1px solid var(--halo-border)',
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(true);
          }}
          className="block w-full cursor-zoom-in focus:outline-none"
          title="Click to enlarge"
        >
          <img
            src={resolvedUrl}
            alt={label}
            onError={() => setError('Image failed to load')}
            className={`block max-w-full rounded-xl object-contain ${
              compact ? 'max-h-44' : 'max-h-[440px]'
            }`}
          />
        </button>

        <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(true);
            }}
            className="halo-press inline-flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-md"
            style={{
              background: 'rgba(10, 12, 18, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#f8fafc',
            }}
            title="Zoom image"
            aria-label="Zoom image"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="halo-press inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium backdrop-blur-md"
            style={{
              background: 'rgba(10, 12, 18, 0.72)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#f8fafc',
            }}
            title="Copy path"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy path
              </>
            )}
          </button>
        </div>
      </div>

      {lightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-6 backdrop-blur-md"
            style={{ background: 'var(--halo-overlay)' }}
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={label}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxOpen(false);
              }}
              className="halo-press absolute top-4 right-4 inline-flex h-9 w-9 items-center justify-center rounded-full"
              style={{
                background: 'var(--halo-surface)',
                border: '1px solid var(--halo-border-strong)',
                color: 'var(--halo-text-strong)',
              }}
              title="Close (Esc)"
              aria-label="Close image preview"
            >
              <X className="h-4 w-4" />
            </button>

            <img
              src={resolvedUrl}
              alt={label}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
              style={{ border: '1px solid var(--halo-border-strong)' }}
            />
          </div>,
          document.body
        )}
    </>
  );
}
