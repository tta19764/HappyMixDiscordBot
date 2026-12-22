import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';

const looks: Record<string, { label: TextKey; icon: IconName; color: string }> = {
  emf: { label: 'Ph_Ev_emf', icon: 'emf', color: 'text-c-coral' },
  dots: { label: 'Ph_Ev_dots', icon: 'dots', color: 'text-c-mint' },
  uv: { label: 'Ph_Ev_uv', icon: 'uv', color: 'text-c-violet' },
  freezing: { label: 'Ph_Ev_freezing', icon: 'freezing', color: 'text-c-sky' },
  orb: { label: 'Ph_Ev_orb', icon: 'orb', color: 'text-c-slate' },
  writing: { label: 'Ph_Ev_writing', icon: 'writing', color: 'text-c-amber' },
  spiritbox: { label: 'Ph_Ev_spiritbox', icon: 'spiritbox', color: 'text-c-pink' },
};
const unknown = { label: 'Ph_Evidence', icon: 'ghost', color: 'text-text-muted' } as const;

export const evidenceLook = (id: string) => looks[id] ?? unknown;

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
