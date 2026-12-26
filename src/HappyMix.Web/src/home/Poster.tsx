import { useState } from 'react';
import { cn } from '@/lib/cn';

/** The poster of a film or a series, or a game's picture; it goes away when it can't be loaded. */
export function Poster({ url, className }: { url: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={cn('aspect-2/3 shrink-0 self-start rounded-control bg-surface-2 object-cover', className)}
    />
  );
}
