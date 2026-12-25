import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { type IconName, isRole, type Shape, shapes } from './icons';

const roles = import.meta.glob<string>('../assets/roles/*.png', { eager: true, query: '?url', import: 'default' });

/**
 * An icon that moves once when the item around it (an element with the class "icon-host") is hovered or focused. The
 * text next to it says what it is, so screen readers skip it.
 */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  if (isRole(name)) {
    const mask = `url("${roles[`../assets/roles/${name}.png`]}") center / contain no-repeat`;
    return (
      <span
        aria-hidden="true"
        className={cn('inline-block size-5 shrink-0 bg-current', className)}
        style={{ mask, WebkitMask: mask }}
      />
    );
  }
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
