import { useId } from 'react';
import { cn } from '@/lib/cn';
import { badges } from './badges';

/** The badge someone rented. It moves once when what it is in is pointed at. */
export function BadgeIcon({ look, title, className }: { look: string; title?: string; className?: string }) {
  const id = useId();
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
        <linearGradient id={id} x1="0" y1="0" x2=".5" y2="1">
          <stop stopColor="currentColor" stopOpacity=".72" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".14" />
        </linearGradient>
        <g className={badge.move}>
          <path d={badge.path} fill={`url(#${id})`} />
          {badge.lines && <path d={badge.lines} fill="none" />}
        </g>
      </svg>
    </span>
  );
}
