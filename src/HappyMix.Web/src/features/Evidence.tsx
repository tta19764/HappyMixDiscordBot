import { Icon } from '@/components/Icon';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { evidenceLook } from './names';

/** One evidence: its icon in its own color and its name. */
export function Evidence({
  id,
  note,
  className,
}: {
  id: string;
  /** What is special about it for this ghost: always shown, or a fake one. */
  note?: string;
  className?: string;
}) {
  const t = useText();
  const { label, icon, color } = evidenceLook(id);
  return (
    <span className={cn('flex min-w-0 items-center gap-2 text-small', className)}>
      <Icon name={icon} className={cn('size-4.5', color)} />
      <span className="truncate">{t(label)}</span>
      {note && <span className="shrink-0 text-caption text-text-subtle">({note})</span>}
    </span>
  );
}
