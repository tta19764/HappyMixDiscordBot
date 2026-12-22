import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { type IconName, type Shape, shapes } from './icons';

/**
 * An icon that moves once when the item around it (an element with the class "icon-host") is hovered or focused. The
 * text next to it says what it is, so screen readers skip it.
 */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn('icon size-5 shrink-0 overflow-visible fill-none stroke-[1.75] stroke-current', className)}
      strokeLinecap="square"
      strokeLinejoin="miter"
    >
      {(shapes[name] as Shape[]).map((shape) => {
        const [path, move, turn] = typeof shape === 'string' ? [shape] : shape;
        const drawn = move === 'draw' || move === 'check';
        return (
          <path
            key={path}
            d={path}
            className={move && `i-${move}`}
            pathLength={drawn ? 1 : undefined}
            style={turn ? ({ '--i': turn } as CSSProperties) : undefined}
          />
        );
      })}
    </svg>
  );
}
