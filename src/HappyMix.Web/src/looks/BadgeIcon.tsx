import { cn } from '@/lib/cn';

/** Paths on the grid of our icons; the second one is drawn as lines only. */
const badges: Record<string, { color: string; move: string; path: string; lines?: string }> = {
  'badge-crown': {
    color: 'amber',
    move: 'i-tilt',
    path: 'M4 18.5V7.5l4.5 4L12 5l3.5 6.5 4.5-4v11z',
    lines: 'M4 15h16',
  },
  'badge-star': {
    color: 'amber',
    move: 'i-turn',
    path: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z',
  },
  'badge-flame': {
    color: 'coral',
    move: 'i-lift',
    path: 'M12.5 2.5c.5 4 5.5 6.5 5.5 11.5a6 6 0 0 1-12 0c0-2.5 1.2-4.3 2.6-5.5.2 1.6.8 2.5 1.9 3 .1-3.5.3-6.5 2-9z',
  },
  'badge-bolt': { color: 'violet', move: 'i-pop', path: 'M13.5 2.5L5 13.5h6l-1.5 8L19 10h-6.5z' },
  'badge-heart': {
    color: 'pink',
    move: 'i-pop',
    path: 'M12 20.5l-7.7-7.8a4.7 4.7 0 0 1 6.7-6.6l1 1 1-1a4.7 4.7 0 0 1 6.7 6.6z',
  },
  'badge-gem': {
    color: 'sky',
    move: 'i-turn',
    path: 'M7 4h10l4 5.5L12 20.5 3 9.5z',
    lines: 'M3 9.5h18M9 9.5l3 11 3-11L12 4z',
  },
  'badge-moon': { color: 'violet', move: 'i-tilt', path: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z' },
  'badge-skull': {
    color: 'slate',
    move: 'i-tilt',
    path: 'M12 3a8 8 0 0 0-8 8c0 2.6 1.2 4.6 3 6v3.5h10V17c1.8-1.4 3-3.4 3-6a8 8 0 0 0-8-8z',
    lines: 'M8.5 10.5v1.5M15.5 10.5v1.5M10.5 17.5v3M13.5 17.5v3',
  },
  'badge-paw': {
    color: 'coral',
    move: 'i-lift',
    path: 'M12 12.5c3 0 5.3 2.7 5.3 5 0 1.8-1.3 3-2.9 3-.9 0-1.5-.4-2.4-.4s-1.5.4-2.4.4c-1.6 0-2.9-1.2-2.9-3 0-2.3 2.3-5 5.3-5zM5 8.9a1.7 1.9 0 1 1 0 3.8 1.7 1.9 0 0 1 0-3.8zM9.2 4.2a1.7 2 0 1 1 0 4 1.7 2 0 0 1 0-4zM14.8 4.2a1.7 2 0 1 1 0 4 1.7 2 0 0 1 0-4zM19 8.9a1.7 1.9 0 1 1 0 3.8 1.7 1.9 0 0 1 0-3.8z',
  },
  'badge-clover': {
    color: 'mint',
    move: 'i-tilt',
    path: 'M12 3a3.7 3.7 0 0 1 3.2 5.6 3.7 3.7 0 1 1-1.7 6.4h-3a3.7 3.7 0 1 1-1.7-6.4A3.7 3.7 0 0 1 12 3z',
    lines: 'M12 11.5c0 4 .8 6.5 3 9.5',
  },
  'badge-sword': {
    color: 'slate',
    move: 'i-tilt',
    path: 'M20.5 3.5l-1 5L9.5 18.5 5.5 14.5 15.5 4.5z',
    lines: 'M4 12.5l7.5 7.5M7 17l-3.5 3.5',
  },
  'badge-anchor': {
    color: 'sky',
    move: 'i-tilt',
    path: 'M12 2.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
    lines: 'M12 7.5V21M8 11h8M4 13.5c.5 4.5 3.5 7.5 8 7.5s7.5-3 8-7.5',
  },
  'badge-target': {
    color: 'coral',
    move: 'i-pop',
    path: 'M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14z',
    lines: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 12h.01',
  },
  'badge-pickaxe': {
    color: 'amber',
    move: 'i-tilt',
    path: 'M5 5.5C10 2 17 3.5 20 12c.4 1.2.3 2.5 0 4C17.5 10.5 13.5 6.5 5 5.5z',
    lines: 'M14.5 8.5L4 20',
  },
  'badge-potion': {
    color: 'mint',
    move: 'i-tilt',
    path: 'M9.5 3.5h5v5l4.6 8.2a2.5 2.5 0 0 1-2.2 3.8H7.1a2.5 2.5 0 0 1-2.2-3.8L9.5 8.5z',
    lines: 'M8 3.5h8M7 14.5h10M10.5 17.5h.01',
  },
  'badge-ghost': {
    color: 'violet',
    move: 'i-lift',
    path: 'M12 3a7 7 0 0 0-7 7v10.5l2.5-2 2.3 2 2.2-2 2.2 2 2.3-2 2.5 2V10a7 7 0 0 0-7-7z',
    lines: 'M9.5 10.5h.01M14.5 10.5h.01',
  },
  'badge-mic': {
    color: 'mint',
    move: 'i-pop',
    path: 'M12 2.5a3.5 3.5 0 0 1 3.5 3.5v5a3.5 3.5 0 0 1-7 0V6A3.5 3.5 0 0 1 12 2.5z',
    lines: 'M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7',
  },
  'badge-chat': {
    color: 'sky',
    move: 'i-tilt',
    path: 'M6 4h12a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 18 16h-5.5L7.5 20.5V16H6a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 6 4z',
    lines: 'M8 10h.01M12 10h.01M16 10h.01',
  },
  'badge-pad': {
    color: 'violet',
    move: 'i-tilt',
    path: 'M7.5 6.5h9a5 5 0 0 1 4.9 4.2l.8 4.6a2.6 2.6 0 0 1-4.6 2L16 15H8l-1.6 2.3a2.6 2.6 0 0 1-4.6-2l.8-4.6a5 5 0 0 1 4.9-4.2z',
    lines: 'M8 9v3M6.5 10.5h3M15 10.5h.01M17.5 10.5h.01',
  },
  'badge-shield': {
    color: 'amber',
    move: 'i-turn',
    path: 'M12 2.5l8 3v6c0 5-3.3 8.4-8 10-4.7-1.6-8-5-8-10v-6z',
    lines: 'M12 7v10M8 10.5h8',
  },
  'badge-quill': {
    color: 'pink',
    move: 'i-lift',
    path: 'M20.5 3.5C12 3.5 6.5 8.5 6.5 16v1.5H8c7.5 0 12.5-5.5 12.5-14z',
    lines: 'M3.5 20.5L14 10',
  },
  'badge-dice': {
    color: 'coral',
    move: 'i-turn',
    path: 'M6.5 3.5h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3z',
    lines: 'M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  },
};

/** The badge someone rented. It moves once when what it is in is pointed at. */
export function BadgeIcon({ look, title, className }: { look: string; title?: string; className?: string }) {
  const badge = badges[look];
  if (!badge) return null;
  return (
    <span title={title} aria-hidden="true" className={cn('look-badge inline-block size-4 shrink-0', className)}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="icon size-full overflow-visible stroke-current stroke-2"
        style={{ color: `var(--hm-c-${badge.color})` }}
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <g className={badge.move}>
          <path d={badge.path} fill="currentColor" fillOpacity=".28" />
          {badge.lines && <path d={badge.lines} fill="none" />}
        </g>
      </svg>
    </span>
  );
}
