import type { BrandIcon } from '../types/halo';

interface AILogoProps {
  brand: BrandIcon;
  size?: number;
  color?: string;
  className?: string;
}

export function AILogo({ brand, size = 16, color, className = '' }: AILogoProps) {
  switch (brand) {
    case 'claude': {
      const c = color ?? '#D97757';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <g stroke={c} strokeWidth="2.1" strokeLinecap="round">
            <line x1="12" y1="2.8" x2="12" y2="21.2" />
            <line x1="2.8" y1="12" x2="21.2" y2="12" />
            <line x1="5.5" y1="5.5" x2="18.5" y2="18.5" />
            <line x1="18.5" y1="5.5" x2="5.5" y2="18.5" />
          </g>
          <g stroke={c} strokeWidth="1.5" strokeLinecap="round" opacity="0.82">
            <line x1="8.4" y1="3.4" x2="15.6" y2="20.6" />
            <line x1="15.6" y1="3.4" x2="8.4" y2="20.6" />
          </g>
          <circle cx="12" cy="12" r="2.1" fill={c} />
        </svg>
      );
    }

    case 'chatgpt': {
      const c = color ?? '#10A37F';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <g stroke={c} strokeWidth="1.75" strokeLinejoin="round">
            <ellipse cx="12" cy="12" rx="8.6" ry="3.7" transform="rotate(0 12 12)" />
            <ellipse cx="12" cy="12" rx="8.6" ry="3.7" transform="rotate(60 12 12)" />
            <ellipse cx="12" cy="12" rx="8.6" ry="3.7" transform="rotate(120 12 12)" />
          </g>
        </svg>
      );
    }

    case 'codex': {
      const c = color ?? '#10A37F';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M12 2.5L20 7.1V16.9L12 21.5L4 16.9V7.1L12 2.5Z"
            stroke={c}
            strokeWidth="1.8"
            strokeLinejoin="round"
            fill={c}
            fillOpacity="0.14"
          />
          <path
            d="M8.5 9.8L11.2 12L8.5 14.2M12.6 14.2H15.6"
            stroke={c}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'gemini': {
      const c = color ?? '#4E8CFF';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M12 2.4C12.8 8.2 15.8 11.2 21.6 12C15.8 12.8 12.8 15.8 12 21.6C11.2 15.8 8.2 12.8 2.4 12C8.2 11.2 11.2 8.2 12 2.4Z"
            fill={c}
          />
        </svg>
      );
    }

    case 'agy': {
      const c = color ?? '#A78BFA';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <ellipse
            cx="12"
            cy="12.5"
            rx="9"
            ry="4.2"
            transform="rotate(-24 12 12.5)"
            stroke={c}
            strokeWidth="1.8"
          />
          <circle cx="12" cy="12" r="3.4" fill={c} />
          <circle cx="18.2" cy="7.2" r="1.5" fill={c} />
        </svg>
      );
    }

    case 'aion': {
      const c = color ?? '#22D3EE';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <circle cx="12" cy="12" r="8.2" stroke={c} strokeWidth="1.7" />
          <circle cx="12" cy="12" r="3" fill={c} fillOpacity="0.3" stroke={c} strokeWidth="1.5" />
          <circle cx="12" cy="3.8" r="1.5" fill={c} />
          <circle cx="19.1" cy="16.1" r="1.3" fill={c} />
          <circle cx="4.9" cy="16.1" r="1.3" fill={c} />
        </svg>
      );
    }

    default: {
      const c = color ?? '#64748B';
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect
            x="3.5"
            y="3.5"
            width="17"
            height="17"
            rx="5"
            stroke={c}
            strokeWidth="1.8"
            fill={c}
            fillOpacity="0.16"
          />
          <circle cx="12" cy="12" r="3.2" fill={c} />
        </svg>
      );
    }
  }
}
