import type { ReactNode } from 'react';

/** Icone semplici a tratto (stile "outline"), 18 px. */
const svg = (d: ReactNode, size = 18) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="ico">
    {d}
  </svg>
);

export const Icon = {
  /** Logo: segnaposto con le piazzole, versione scura. */
  logo: (
    <svg viewBox="0 0 64 64" width="28" height="28" aria-hidden className="logo">
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e3354" />
          <stop offset="1" stopColor="#0f1b2e" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#logo-bg)" />
      <path d="M32 9c-10 0-18 7.6-18 17.4C14 39 32 55 32 55s18-16 18-28.6C50 16.6 42 9 32 9Z" fill="#fff" />
      <rect x="21.5" y="18" width="9" height="6.5" rx="1.3" fill="#2f6bff" />
      <rect x="33.5" y="18" width="9" height="6.5" rx="1.3" fill="#ffb020" />
      <rect x="21.5" y="27.5" width="9" height="6.5" rx="1.3" fill="#ffb020" />
      <rect x="33.5" y="27.5" width="9" height="6.5" rx="1.3" fill="#2f6bff" />
    </svg>
  ),
  map: svg(<path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Zm0 0v13m6-10v13" />),
  table: svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 10v10" />
    </>,
  ),
  file: svg(
    <>
      <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z" />
    </>,
  ),
  plus: svg(<path d="M12 5v14M5 12h14" />),
  open: svg(<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1M4 7v10a2 2 0 0 0 2 2h11l3-8H8l-3 8" />),
  save: svg(
    <>
      <path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4Z" />
      <path d="M8 4v5h7V4M8 20v-6h8v6" />
    </>,
  ),
  photo: svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5-9 9" />
    </>,
  ),
  upload: svg(<path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />),
  download: svg(<path d="M12 4v12m0 0-4-4m4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />),
  magnet: svg(<path d="M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4H6Zm0 4h4m4 0h4" />),
  layers: svg(<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />),
  print: svg(
    <>
      <path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      <rect x="7" y="14" width="10" height="6" rx="1" />
    </>,
  ),
  close: svg(<path d="M6 6l12 12M18 6 6 18" />),
  chevron: svg(<path d="m6 9 6 6 6-6" />, 14),
  sliders: svg(<path d="M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0M16 4v4M10 10v4M18 16v4" />),
  panel: svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16" />
    </>,
  ),
  share: svg(
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" />
    </>,
  ),
  users: svg(
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 19a6 6 0 0 0-2.5-4.9" />
    </>,
    14,
  ),
  trash: svg(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />, 15),
  sun: svg(
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>,
  ),
  moon: svg(<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />),
  printSm: svg(
    <>
      <path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      <rect x="7" y="14" width="10" height="6" rx="1" />
    </>,
    14,
  ),
  noPrint: svg(
    <>
      <path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" opacity="0.45" />
      <path d="M3 3l18 18" />
    </>,
    14,
  ),
  pencil: svg(<path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />, 13),
  columns: svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </>,
    16,
  ),
  sparkle: svg(<path d="M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6" />),
};
