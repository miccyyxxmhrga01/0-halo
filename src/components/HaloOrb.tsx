import { useEffect, useId, useRef, useState } from 'react';
import { useHaloStore } from '../store/useHaloStore';
import { HaloOrbWebGLRenderer } from './haloOrbShader';

interface HaloOrbProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

const FREEZE_FRAME_SEC = 3.2;

/**
 * Lightweight inline SVG emblem matching the frosted glass + 3-ring
 * chromatic orbital orb for small icons (sidebar, settings) and non-WebGL fallback.
 */
function HaloOrbMiniSvg({
  size,
  animated,
  isLight,
}: {
  size: number;
  animated: boolean;
  isLight: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const sphereGrad = `orb-sphere-${uid}`;
  const prismGrad = `orb-prism-${uid}`;
  const ringGrad = `orb-ring-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className="block h-full w-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={sphereGrad} cx="36%" cy="34%" r="68%">
          <stop offset="0%" stopColor={isLight ? '#e2e8f0' : '#f1f5f9'} />
          <stop offset="48%" stopColor={isLight ? '#64748b' : '#94a3b8'} />
          <stop offset="82%" stopColor={isLight ? '#1e293b' : '#262932'} />
          <stop offset="100%" stopColor={isLight ? '#0f172a' : '#090b10'} />
        </radialGradient>
        <linearGradient id={prismGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.9" />
          <stop offset="42%" stopColor="#ffffff" stopOpacity="0.7" />
          <stop offset="72%" stopColor="#00ff66" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#ff2a1a" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={ringGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={isLight ? '#334155' : '#94a3b8'} stopOpacity="0.88" />
          <stop offset="50%" stopColor={isLight ? '#0f172a' : '#ffffff'} stopOpacity="0.52" />
          <stop offset="100%" stopColor={isLight ? '#475569' : '#64748b'} stopOpacity="0.82" />
        </linearGradient>
      </defs>

      {/* Back tilted ring arc */}
      <g
        className={animated ? 'halo-orb-mini-ring-a' : undefined}
        style={{ transformOrigin: '32px 32px' }}
      >
        <ellipse
          cx="32"
          cy="32"
          rx="29"
          ry="11"
          transform="rotate(-38 32 32)"
          stroke={`url(#${ringGrad})`}
          strokeWidth="1.5"
          strokeOpacity="0.75"
        />
      </g>

      {/* Second tilted ring */}
      <g
        className={animated ? 'halo-orb-mini-ring-b' : undefined}
        style={{ transformOrigin: '32px 32px' }}
      >
        <ellipse
          cx="32"
          cy="32"
          rx="28"
          ry="12.5"
          transform="rotate(42 32 32)"
          stroke={`url(#${prismGrad})`}
          strokeWidth="1.25"
          strokeOpacity="0.7"
        />
      </g>

      {/* Frosted silver-obsidian glass core */}
      <circle cx="32" cy="32" r="14.5" fill={`url(#${sphereGrad})`} />
      {/* Dark interior glass pocket */}
      <path
        d="M27 25c4 1 6 5 4 9s-7 4-9 2c3-2 4-7 5-11z"
        fill="#05070b"
        fillOpacity={isLight ? '0.62' : '0.78'}
      />
      {/* Prismatic rim highlight */}
      <circle
        cx="32"
        cy="32"
        r="14.5"
        stroke={`url(#${prismGrad})`}
        strokeWidth="1.2"
        strokeOpacity="0.8"
      />
      {/* Sharp tiny diagonal liquid-glass glint */}
      <path
        d="M17 44l11-9 5 2-11 7z"
        fill="#e2f7ff"
        fillOpacity="0.45"
      />

      {/* Front shallow orbital ring */}
      <g
        className={animated ? 'halo-orb-mini-ring-c' : undefined}
        style={{ transformOrigin: '32px 32px' }}
      >
        <ellipse
          cx="32"
          cy="32"
          rx="27"
          ry="8"
          transform="rotate(14 32 32)"
          stroke={isLight ? '#1e293b' : '#cbd5e1'}
          strokeWidth="1.25"
          strokeOpacity="0.7"
        />
      </g>
    </svg>
  );
}

export function HaloOrb({ size = 168, animated = true, className = '' }: HaloOrbProps) {
  const resolvedTheme = useHaloStore((s) => s.resolvedTheme);
  const isLight = resolvedTheme === 'light';
  const useWebGL = size > 36;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<HaloOrbWebGLRenderer | null>(null);
  const lightRef = useRef(isLight);
  lightRef.current = isLight;

  const [webglFailed, setWebglFailed] = useState(false);

  // Initialize WebGL renderer once for hero-sized orb
  useEffect(() => {
    if (!useWebGL) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = HaloOrbWebGLRenderer.create(canvas, size);
    if (!renderer) {
      setWebglFailed(true);
      return;
    }

    rendererRef.current = renderer;
    setWebglFailed(false);
    renderer.render(FREEZE_FRAME_SEC, lightRef.current);

    return () => {
      rendererRef.current = null;
      renderer.dispose();
    };
  }, [useWebGL, size]);

  // Animation loop (paused automatically when tab is hidden or reduced motion is active)
  useEffect(() => {
    if (!useWebGL || webglFailed) return;
    const renderer = rendererRef.current;
    if (!renderer) return;

    if (!animated) {
      renderer.render(FREEZE_FRAME_SEC, lightRef.current);
      return;
    }

    let rafId = 0;
    let disposed = false;
    let elapsed = FREEZE_FRAME_SEC;
    let lastNow = performance.now();

    const frame = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastNow) * 0.001, 0.1);
      lastNow = now;
      if (document.visibilityState === 'visible') {
        elapsed += dt;
        renderer.render(elapsed, lightRef.current);
      }
      rafId = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastNow = performance.now();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [useWebGL, webglFailed, animated, size]);

  // Re-render immediately on theme switch when static
  useEffect(() => {
    if (!useWebGL || animated || webglFailed) return;
    rendererRef.current?.render(FREEZE_FRAME_SEC, isLight);
  }, [useWebGL, animated, webglFailed, isLight]);

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {useWebGL && !webglFailed ? (
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          style={{ width: size, height: size }}
        />
      ) : (
        <HaloOrbMiniSvg size={size} animated={animated} isLight={isLight} />
      )}
    </div>
  );
}
