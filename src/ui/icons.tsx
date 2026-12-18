import type { SVGProps } from 'react';

export type IconName =
  | 'home'
  | 'relax'
  | 'sleep'
  | 'auto'
  | 'enter'
  | 'sit'
  | 'stand'
  | 'walk'
  | 'leave'
  | 'lost'
  | 'sun'
  | 'moon'
  | 'reset'
  | 'close'
  | 'power'
  | 'minus'
  | 'plus'
  | 'lock'
  | 'sparkle'
  | 'chevronRight'
  | 'curtain'
  | 'ac'
  | 'tv'
  | 'lamp'
  | 'pendant'
  | 'check'
  | 'info'
  | 'alert'
  | 'signal'
  | 'video'
  | 'upload'
  | 'play'
  | 'pause'
  | 'stop'
  | 'shield';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

const common = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function Icon({ name, size = 20, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      {...common}
      {...props}
    >
      {name === 'home' && (
        <>
          <path d="M3.2 11.2 12 4l8.8 7.2" />
          <path d="M5.6 10.2V20h12.8v-9.8" />
          <path d="M9.7 20v-5.5h4.6V20" />
        </>
      )}
      {name === 'relax' && (
        <>
          <path d="M6.2 11V8.2A2.2 2.2 0 0 1 8.4 6h7.2a2.2 2.2 0 0 1 2.2 2.2V11" />
          <path d="M4 12.6a1.6 1.6 0 0 1 3.2 0V16h9.6v-3.4a1.6 1.6 0 0 1 3.2 0V19H4z" />
          <path d="M6 19v1.6M18 19v1.6" />
        </>
      )}
      {name === 'sleep' && (
        <>
          <path d="M20.4 14.7A8.7 8.7 0 0 1 9.3 3.6a8.7 8.7 0 1 0 11.1 11.1Z" />
          <path d="M16.8 4.2v2.6M15.5 5.5h2.6" />
        </>
      )}
      {name === 'auto' && (
        <>
          <path d="M10.2 3.4 12 8.7l5.3 1.8L12 12.3l-1.8 5.3-1.8-5.3-5.3-1.8L8.4 8.7z" />
          <path d="m18.2 15 .9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9z" />
        </>
      )}
      {name === 'enter' && (
        <>
          <path d="M13.2 4H18a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4.8" />
          <path d="M3 12h10.2" />
          <path d="m9.4 8.2 3.8 3.8-3.8 3.8" />
        </>
      )}
      {name === 'leave' && (
        <>
          <path d="M13.2 4H18a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4.8" />
          <path d="M14.2 12H4" />
          <path d="m7.8 8.2-3.8 3.8 3.8 3.8" />
        </>
      )}
      {name === 'sit' && (
        <>
          <circle cx="11.2" cy="4.9" r="2" />
          <path d="M8.8 9.3h4.8l1.7 5.4H9.8l-1-3.3z" />
          <path d="M12.2 14.7v4.5c0 .7-.6 1.2-1.3 1.2H6.2" />
          <path d="M15.4 14.9h2.2a1.6 1.6 0 0 1 1.6 1.6V20h-2.1" />
          <path d="M8.7 8.9 6.2 11l.7 3.8" />
        </>
      )}
      {name === 'stand' && (
        <>
          <circle cx="12" cy="4.6" r="2" />
          <path d="M12 8.2v8.2" />
          <path d="m8 11.8 4-3.8 4 3.8" />
          <path d="m8.8 20 3.2-3.6 3.2 3.6" />
        </>
      )}
      {name === 'walk' && (
        <>
          <circle cx="13" cy="4.4" r="2" />
          <path d="m12.6 8.4-2.4 4.3 2.5 1.9 1.3 4.8" />
          <path d="m12.7 9.1 2.5 2.8 2.5.8" />
          <path d="m10.2 12.7-2.8 1.7" />
          <path d="m10.5 15.2-2.2 2.2" />
        </>
      )}
      {name === 'lost' && (
        <>
          <path d="M4.8 10.2a10.4 10.4 0 0 1 14.4 0" />
          <path d="M7.8 13.2a6.1 6.1 0 0 1 8.4 0" />
          <circle cx="12" cy="17" r="1" fill="currentColor" stroke="none" />
          <path d="M4 4 20 20" />
        </>
      )}
      {name === 'sun' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
        </>
      )}
      {name === 'moon' && (
        <path d="M20 14.7A8.4 8.4 0 0 1 9.3 4a8.4 8.4 0 1 0 10.7 10.7Z" />
      )}
      {name === 'reset' && (
        <>
          <path d="M20 12a8 8 0 1 1-2.35-5.65" />
          <path d="M20 4.2v5h-5" />
        </>
      )}
      {name === 'close' && <path d="m6 6 12 12M18 6 6 18" />}
      {name === 'power' && (
        <>
          <path d="M12 3.2v8.2" />
          <path d="M6.7 6.4a8 8 0 1 0 10.6 0" />
        </>
      )}
      {name === 'minus' && <path d="M5 12h14" />}
      {name === 'plus' && <path d="M12 5v14M5 12h14" />}
      {name === 'lock' && (
        <>
          <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
          <path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7" />
          <circle cx="12" cy="15" r="1.1" fill="currentColor" stroke="none" />
        </>
      )}
      {name === 'sparkle' && (
        <>
          <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
          <path d="M18.5 15.5v3M17 17h3" />
        </>
      )}
      {name === 'chevronRight' && <path d="m9 5 7 7-7 7" />}
      {name === 'curtain' && (
        <>
          <path d="M3.5 3.5h17v17h-17z" />
          <path d="M12 3.5v17M3.5 3.5c2.6 2.7 2.6 5.8 0 8.2M20.5 3.5c-2.6 2.7-2.6 5.8 0 8.2" />
          <path d="M6.5 20.5V15M17.5 20.5V15" />
        </>
      )}
      {name === 'ac' && (
        <>
          <rect x="3.2" y="4.5" width="17.6" height="8.6" rx="2.3" />
          <path d="M6.8 9.4h10.4M7.4 17.2c1 .9 2 .9 3 0s2-.9 3 0 2 .9 3 0" />
          <path d="M8 19.9c.8.7 1.6.7 2.4 0" />
        </>
      )}
      {name === 'tv' && (
        <>
          <rect x="3" y="4.5" width="18" height="12" rx="1.6" />
          <path d="M9 20h6M12 16.5V20" />
        </>
      )}
      {name === 'lamp' && (
        <>
          <path d="M8.2 3.8h7.6l2.4 8.4H5.8z" />
          <path d="M12 12.2V20M8.2 20h7.6" />
          <path d="M12 3.8V2.2" />
        </>
      )}
      {name === 'pendant' && (
        <>
          <path d="M12 2.4v4.2" />
          <path d="M6.2 15.6a5.8 5.8 0 0 1 11.6 0z" />
          <path d="M8.4 18.8h7.2" />
          <path d="M12 8v2.2" />
        </>
      )}
      {name === 'check' && <path d="m4.5 12.5 5 5L19.8 7" />}
      {name === 'info' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5.2M12 7.6v.3" />
        </>
      )}
      {name === 'alert' && (
        <>
          <path d="M12 3.6 21 19.5H3z" />
          <path d="M12 9.5v4.6M12 16.9v.2" />
        </>
      )}
      {name === 'signal' && (
        <>
          <path d="M4.5 17.5v-2.8M9 17.5v-5.2M13.5 17.5V9.6M18 17.5V6.4" />
        </>
      )}
      {name === 'video' && (
        <>
          <rect x="3" y="6" width="12.5" height="12" rx="2.2" />
          <path d="m15.5 10.2 5.5-3v9.6l-5.5-3z" />
        </>
      )}
      {name === 'upload' && (
        <>
          <path d="M12 15.5V4.2M7.8 8.2 12 4l4.2 4.2" />
          <path d="M4.2 14.5v4.2a1.3 1.3 0 0 0 1.3 1.3h13a1.3 1.3 0 0 0 1.3-1.3v-4.2" />
        </>
      )}
      {name === 'play' && <path d="M8 5.2 19 12 8 18.8z" />}
      {name === 'pause' && (
        <>
          <path d="M8.2 5.5v13M15.8 5.5v13" strokeWidth="2.6" />
        </>
      )}
      {name === 'stop' && <rect x="6.2" y="6.2" width="11.6" height="11.6" rx="1.6" />}
      {name === 'shield' && (
        <>
          <path d="M12 3.4 19 6v5.5c0 4.3-2.8 7.5-7 9.1-4.2-1.6-7-4.8-7-9.1V6z" />
          <path d="m8.8 12 2.2 2.2 4.4-4.5" />
        </>
      )}
    </svg>
  );
}

export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="asb-mark-bg" x1="5" y1="4" x2="43" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#26271f" />
          <stop offset="1" stopColor="#11120e" />
        </linearGradient>
        <linearGradient id="asb-mark-gold" x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F8E7BF" />
          <stop offset="0.5" stopColor="#D9B471" />
          <stop offset="1" stopColor="#F0D6A2" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="45" height="45" rx="14" fill="url(#asb-mark-bg)" />
      <rect x="1.5" y="1.5" width="45" height="45" rx="14" stroke="rgba(255,255,255,0.15)" />
      <path
        d="M13.5 29.4c5.8 0 8.4-2.5 10.5-6.3 2.1 3.8 4.7 6.3 10.5 6.3-5.8 0-8.4 2.5-10.5 6.3-2.1-3.8-4.7-6.3-10.5-6.3Z"
        fill="url(#asb-mark-gold)"
      />
      <path
        d="M17.3 20.9c3.4-.3 5.1-1.8 6.7-4.4 1.6 2.6 3.3 4.1 6.7 4.4-3.4.4-5.1 1.9-6.7 4.5-1.6-2.6-3.3-4.1-6.7-4.5Z"
        fill="url(#asb-mark-gold)"
        opacity="0.92"
      />
      <circle cx="35.2" cy="13.2" r="2.3" fill="#F6E8C6" />
    </svg>
  );
}
