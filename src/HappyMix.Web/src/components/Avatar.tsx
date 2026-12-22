import { useState } from 'react';
import { cn } from '@/lib/cn';

const colors = ['bg-c-sky', 'bg-c-pink', 'bg-c-amber', 'bg-c-coral', 'bg-c-mint', 'bg-c-violet'];

/** The same colour for the same id every time. */
export const colorOf = (id: string) => {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return colors[sum % colors.length];
};

const initials = (name: string) =>
  name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase() || '?';

/** A picture, or initials on a colour when there is none or it doesn't load. The name is always next to it as text. */
export function Avatar({
  id,
  name,
  url,
  className,
}: {
  id: string;
  name: string;
  url?: string | null;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const shape = cn('size-8 shrink-0 rounded-full', className);
  if (url && !broken)
    return (
      <img src={url} alt="" loading="lazy" className={cn(shape, 'object-cover')} onError={() => setBroken(true)} />
    );
  return (
    <span
      aria-hidden="true"
      className={cn(shape, colorOf(id), 'grid place-items-center text-caption font-semibold text-bg')}
    >
      {initials(name)}
    </span>
  );
}
