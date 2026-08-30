import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

const base = (p: P) => ({
  width: p.size ?? 16,
  height: p.size ?? 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  ...p,
});

export const IconFlame = (p: P) => (
  <svg {...base(p)} stroke="none" fill="currentColor">
    <path d="M12 2c1.6 4.8-4.8 6.6-4.8 12.6a6.4 6.4 0 0 0 12.8 0c0-3.1-1.6-4.8-2.4-7.1-1.6 1.5-2.3 3.2-2.3 4.8-1.7-2.4-3.3-5.5-3.3-10.3z" />
  </svg>
);

export const IconSatellite = (p: P) => (
  <svg {...base(p)}>
    <path d="m9 7 4-4 4 4-4 4z" />
    <path d="m13 11-4 4" />
    <path d="M7 13l-3 3 4 4 3-3" />
    <path d="M14 6l3-3" />
    <circle cx="18.5" cy="5.5" r="1" />
    <path d="M9 19a8 8 0 0 0 5.5-2.5" />
  </svg>
);

export const IconCrosshair = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="7" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const IconDownload = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3v11" />
    <path d="m7 10 5 5 5-5" />
    <path d="M4 20h16" />
  </svg>
);

export const IconX = (p: P) => (
  <svg {...base(p)}>
    <path d="m5 5 14 14M19 5 5 19" />
  </svg>
);

export const IconAlert = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3 2.5 20h19L12 3z" />
    <path d="M12 9.5v4.5" />
    <circle cx="12" cy="17" r="0.4" fill="currentColor" />
  </svg>
);

export const IconActivity = (p: P) => (
  <svg {...base(p)}>
    <path d="M2.5 12h4l2.5-7 4.5 14 2.5-7h5.5" />
  </svg>
);

export const IconRefresh = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 12a8 8 0 1 1-2.3-5.6" />
    <path d="M20 3v4h-4" />
  </svg>
);

export const IconTrophy = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" />
    <path d="M7 5H4a3 3 0 0 0 3 4M17 5h3a3 3 0 0 1-3 4" />
    <path d="M12 14v3M8 20h8M10 17h4v3h-4z" />
  </svg>
);

export const IconWifi = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 9.5a12 12 0 0 1 16 0" />
    <path d="M7 13a8 8 0 0 1 10 0" />
    <path d="M10 16.2a4 4 0 0 1 4 0" />
    <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const IconClock = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7v5l3.2 2" />
  </svg>
);

export const IconFile = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 3h8l4 4v14H6V3z" />
    <path d="M14 3v4h4" />
    <path d="M9 12h6M9 16h6" />
  </svg>
);

export const IconPulse = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    <path d="M12 4.5a7.5 7.5 0 0 1 7.5 7.5M12 19.5A7.5 7.5 0 0 1 4.5 12" />
    <path d="M12 7.5A4.5 4.5 0 0 1 16.5 12M12 16.5A4.5 4.5 0 0 1 7.5 12" />
  </svg>
);

export const IconTarget = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const IconBolt = (p: P) => (
  <svg {...base(p)} stroke="none" fill="currentColor">
    <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />
  </svg>
);

export const IconPlay = (p: P) => (
  <svg {...base(p)} stroke="none" fill="currentColor">
    <path d="M7 4.5v15l13-7.5-13-7.5z" />
  </svg>
);

export const IconPause = (p: P) => (
  <svg {...base(p)} stroke="none" fill="currentColor">
    <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
  </svg>
);

export const IconVolume = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
  </svg>
);

export const IconGauge = (p: P) => (
  <svg {...base(p)}>
    <path d="M4.5 19a8.5 8.5 0 1 1 15 0" />
    <path d="m12 14 3.5-5" />
    <circle cx="12" cy="14.5" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconVolumeOff = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    <path d="m17 9 5 6M22 9l-5 6" />
  </svg>
);
