const paths = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  discover: 'M11 4a7 7 0 1 0 4.4 12.5L20 21l1-1-4.5-4.6A7 7 0 0 0 11 4zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2.2a6.8 6.8 0 1 1 0 13.6 6.8 6.8 0 0 1 0-13.6zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z',
  gift: 'M4 9h16v3H4zm1 4h14v8H5zM12 9v12M8.2 9a2.3 2.3 0 1 1 3.8-2.6L12 7l.0-.5A2.3 2.3 0 1 1 15.8 9M3 7h18v2H3z',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4 0-7.5 2-7.5 4.5V21h15v-2.5C19.5 16 16 14 12 14z',
  search: 'M11 4a7 7 0 1 0 4.4 12.5L20 21l1-1-4.5-4.6A7 7 0 0 0 11 4zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  lock: 'M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z',
  bell: 'M12 22a2.5 2.5 0 0 0 2.4-2h-4.8A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5-6.7V3a2 2 0 1 0-4 0v1.3A7 7 0 0 0 5 11v5l-2 2v1h18v-1z',
  back: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  check: 'M5 12l4 4 10-10',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  heart: 'M12 21s-7.5-4.6-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2 4.4-9.5 9-9.5 9z',
  share: 'M18 8a3 3 0 1 0-2.8-4L9.7 7a3 3 0 1 0 0 4l5.5 3a3 3 0 1 0 .8-1.9L10.4 10.2a3 3 0 0 0 0-1.4l5.5-3A3 3 0 0 0 18 8z',
  flag: 'M5 3v18h2v-7h11l-2-4 2-4H7V3z',
  gold: 'M3 8l4 4 5-7 5 7 4-4-2 11H5z',
  settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm8-3.5l-2.1-.7.6-2.2-2-2-2.2.6L13.6 5h-3.2l-.7 2.1-2.2-.6-2 2 .6 2.2L4 12l2.1.7-.6 2.2 2 2 2.2-.6.7 2.1h3.2l.7-2.1 2.2.6 2-2-.6-2.2L20 12z',
  logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  wheel: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2a7 7 0 0 1 6.6 4.6L12 12 5.4 7.6A7 7 0 0 1 12 5zm-7 7a7 7 0 0 1 .4-2.2L12 12l-6.6 4.4A7 7 0 0 1 5 12z',
  ticket: 'M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 0 0-4V4H3z',
  shield: 'M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z',
  chart: 'M4 20h16v2H2V4h2zm2-3l4-5 3 3 5-7 2 1.5-6.5 9L9 15l-3 4z',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  receipt: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM8 8h8M8 12h8M8 16h5',
  star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.3 6.5 20.4l1-6.3L3 9.7l6.2-.9z',
  moon: 'M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z',
  sound: 'M4 9h4l5-4v14l-5-4H4zm13 1a4 4 0 0 1 0 4m3-7a8 8 0 0 1 0 10',
  mute: 'M4 9h4l5-4v14l-5-4H4zm12-2l5 6m0-6l-5 6',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  skip: 'M5 5l10 7-10 7zM17 5h2v14h-2z',
  back10: 'M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z',
  fwd10: 'M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z',
};

export default function Icon({ name, size = 22, className = '', title, filled = false }) {
  const d = paths[name];
  if (!d) return null;
  const solid = filled && ['heart', 'bookmark', 'star', 'coin', 'lock', 'play', 'pause', 'gold'].includes(name);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title}
      fill={solid ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={solid ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function DricoinCoin({ size = 'sm' }) {
  return <span className={`coin ${size === 'lg' ? 'coin-lg' : ''}`} aria-label="Dricoin" title="Dricoin">D</span>;
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="dg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7d774" /><stop offset="1" stopColor="#b8862b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0b0b0e" />
      <path d="M18 14h16c10 0 16 7 16 18s-6 18-16 18H18z" fill="none" stroke="url(#dg)" strokeWidth="6" strokeLinejoin="round" />
      <path d="M26 26l12 6-12 6z" fill="url(#dg)" />
    </svg>
  );
}
