import { cn } from '@/lib/cn';
import { badges } from './badges';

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
