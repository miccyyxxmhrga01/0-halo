import type { ReactNode } from 'react';

interface GlowFieldProps {
  variant?: 'hero' | 'compact';
  active?: boolean;
  className?: string;
  children: ReactNode;
}

const GLYPH_PATTERN = encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='76' viewBox='0 0 220 76'>` +
    `<g fill='rgba(255,255,255,0.42)' font-family='ui-monospace,Consolas,monospace' font-size='9.5' letter-spacing='3'>` +
    `<text x='4' y='14'>+S Q G M O T  0  *</text>` +
    `<text x='12' y='30'>L K H D Q V . * @ X</text>` +
    `<text x='2' y='46'>T u  o C  N + Z  C +</text>` +
    `<text x='16' y='62'>W C T + U N  Q  Z  R</text>` +
    `</g></svg>`
);

export function GlowField({
  variant = 'compact',
  active = false,
  className = '',
  children,
}: GlowFieldProps) {
  const isHero = variant === 'hero';
  const outerRadius = isHero ? 'rounded-[18px]' : 'rounded-full';
  const innerRadius = isHero ? 'rounded-[16.5px]' : 'rounded-full';

  return (
    <div
      className={`halo-glow-wrap isolate relative w-full ${active ? 'halo-glow-fast' : ''} ${className}`}
    >
      {/* Subtle glyph backdrop illuminated softly by the orbiting light beams (hero only) */}
      {isHero && (
        <div
          aria-hidden="true"
          className="halo-glow-matrix pointer-events-none absolute -inset-x-24 -inset-y-16 -z-20"
          style={{
            backgroundImage: `url("data:image/svg+xml,${GLYPH_PATTERN}")`,
            backgroundRepeat: 'repeat',
            backgroundSize: '220px 76px',
          }}
        />
      )}

      {/* Soft outer ambient bloom */}
      <div
        aria-hidden="true"
        className={`halo-glow-bloom pointer-events-none absolute ${
          isHero ? '-inset-3 rounded-[26px]' : '-inset-1.5 rounded-full'
        } -z-10 overflow-hidden`}
      >
        <div className="halo-glow-spinner" />
      </div>

      {/* Crisp 1.5px animated glowing rim */}
      <div className={`relative overflow-hidden p-[1.5px] ${outerRadius}`}>
        <div
          aria-hidden="true"
          className="halo-glow-rim pointer-events-none absolute inset-0"
        >
          <div className="halo-glow-spinner" />
        </div>

        {/* Solid/glass inner surface keeping text and buttons sharp */}
        <div
          className={`relative z-10 ${innerRadius}`}
          style={{
            background: isHero ? 'var(--halo-panel-solid)' : 'var(--halo-input)',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
