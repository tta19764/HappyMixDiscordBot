import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { BadgeIcon } from './BadgeIcon';
import { lookText } from './kinds';
import { useWorn } from './worn';

/**
 * Someone's name in the colors and the font, on the plate and with the badge they rented. On one line a long name is cut and the badge stays;
 * with `wrap` it goes on to the next line. The children come after the name.
 */
export function PersonName({
  id,
  wrap,
  className,
  children,
}: {
  id: string;
  wrap?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const t = useText();
  const { person } = useServer();
  const worn = useWorn(id);
  const badge = worn?.badge && (
    <BadgeIcon
      look={worn.badge}
      title={t(lookText(worn.badge))}
      className={cn('size-[1.05em]', wrap && 'ml-[0.35em] align-[-0.12em]')}
    />
  );
  const name = (
    <span className={cn(worn?.font && `look-${worn.font}`, worn?.name && `look-name look-${worn.name} look-move`)}>
      {person(id).name}
    </span>
  );
  const plate = worn?.plate && `look-plate look-${worn.plate} look-move`;
  if (wrap)
    return (
      <span className={cn(plate, className)}>
        {name}
        {badge}
        {children}
      </span>
    );
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', plate, className)}>
      <span className="truncate">{name}</span>
      {badge}
      {children && <span className="min-w-0 shrink-[99] truncate">{children}</span>}
    </span>
  );
}
