import type { ReactNode } from 'react';

const PATHS = {
  link: <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1-1" />,
  back: <path d="M15 5l-7 7 7 7" />,
  moves: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  hints: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </>
  ),
  look: (
    <>
      <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.9 0-1.6-1-1.7-1-3 0-1.1.9-1.6 2-1.6h2.5c1.9 0 3-1.3 3-3.2 0-4.1-3.9-7.3-8.5-7.3z" />
      <path d="M7.5 12h.01M9.5 8h.01M14.5 8h.01" />
    </>
  ),
  advice: <path d="M9 18h6M10 21h4M9 15.5c0-2-3-3.2-3-6.7a6 6 0 0 1 12 0c0 3.5-3 4.7-3 6.7z" />,
  flip: <path d="M4 9a8 8 0 0 1 14-3l2 2M20 3v5h-5M20 15a8 8 0 0 1-14 3l-2-2M4 21v-5h5" />,
  sound: <path d="M4 10v4h4l5 4V6L8 10H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />,
  mute: <path d="M4 10v4h4l5 4V6L8 10H4zM17 10l4 4M21 10l-4 4" />,
  restart: <path d="M5 12a7 7 0 1 0 2.5-5.4L5 9M5 4v5h5" />,
  undo: <path d="M9 5L4 10l5 5M4 10h10a5.5 5.5 0 0 1 0 11h-3" />,
  draw: <path d="M5 6.5L7.5 5v6M17.5 5l-11 14M14 15a2.3 2.3 0 1 1 4 1.6L14 20h4.5" />,
  resign: <path d="M6 21V4M6 4h12l-3 4 3 4H6" />,
  first: <path d="M18 6l-7 6 7 6M7 6v12" />,
  previous: <path d="M15 6l-7 6 7 6" />,
  next: <path d="M9 6l7 6-7 6" />,
  last: <path d="M6 6l7 6-7 6M17 6v12" />,
  play: <path d="M8 5.5l10 6.5-10 6.5z" />,
  pause: <path d="M9 6v12M15 6v12" />,
  step: <path d="M7 6l8 6-8 6zM18 6v12" />,
  hourglass: <path d="M7 4h10M7 20h10M8 4c0 5 8 6 8 16M16 4c0 5-8 6-8 16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  games: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
      <path d="M12 4v4.5M12 15.5V20M4 12h4.5M15.5 12H20" />
    </>
  ),
  settings: (
    <>
      <path d="M4 8h9M19 8h1M4 16h1M11 16h9" />
      <circle cx="16" cy="8" r="2.5" />
      <circle cx="8" cy="16" r="2.5" />
    </>
  ),
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  check: <path d="M5 13l4 4 10-11" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS | 'github';

export function Icon({ name }: { name: IconName }) {
  if (name === 'github') {
    return (
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.9c-2.8.6-3.4-1.2-3.4-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.2-4.6-1.1-4.6-4.9 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .9-.3 2.8 1a9.7 9.7 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.8-2.3 4.7-4.6 4.9.4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z"
        />
      </svg>
    );
  }
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

/** A blank die face that is also a slashed zero. */
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="4" width="24" height="24" rx="7" />
      <path d="M10.5 21.5l11-11" />
    </svg>
  );
}
