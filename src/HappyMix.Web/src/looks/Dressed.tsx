import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useWorn } from './worn';

const spots = Array.from({ length: 16 }, (_, index) => index);
/** Spread evenly without looking like a grid. */
const spread = (index: number, by: number) => `${Math.round(((index * by) % 1) * 1000) / 10}%`;

export function Effect({ look }: { look: string }) {
  return (
    <span aria-hidden="true" className={cn('look-effect', `look-${look}`)}>
      {look === 'effect-grid' ? (
        <i>
          <i className="look-move" />
        </i>
      ) : look === 'effect-waves' ? (
        [0, 1].map((wave) => (
          <svg key={wave} aria-hidden="true" viewBox="0 0 400 40" preserveAspectRatio="none" className="look-move">
            <path d="M0 20C25 4 75 4 100 20S175 36 200 20 275 4 300 20 375 36 400 20V40H0Z" fill="currentColor" />
          </svg>
        ))
      ) : (
        spots.map((index) => (
          <i
            key={index}
            className="look-move"
            style={{
              left: spread(index, 0.618),
              ['--at' as string]: spread(index, 0.755),
              ['--size' as string]: 0.6 + ((index * 7) % 5) / 5,
              animationDuration: look === 'effect-rain' ? `${1.1 + (index % 5) / 6}s` : `${8 + ((index * 5) % 7)}s`,
              animationDelay: `-${(index * 3.7) % 14}s`,
            }}
          />
        ))
      )}
    </span>
  );
}

/** The effect someone wears, behind the content of a card that is `relative isolate`. It is drawn only while on the screen. */
export function CardEffect({ id, className }: { id: string; className?: string }) {
  const effect = useWorn(id)?.effect;
  const place = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!effect || !place.current) return;
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting ?? false));
    watcher.observe(place.current);
    return () => watcher.disconnect();
  }, [effect]);
  if (!effect) return null;
  return (
    <span
      ref={place}
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 -z-1 rounded-[inherit]', className)}
    >
      {seen && <Effect look={effect} />}
    </span>
  );
}

/** A mini profile or the top of a profile, with the effect someone wears behind it. */
export function Dressed({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const effect = useWorn(id)?.effect;
  return (
    <div className={cn('relative isolate', className)}>
      {effect && <Effect look={effect} />}
      {children}
    </div>
  );
}
