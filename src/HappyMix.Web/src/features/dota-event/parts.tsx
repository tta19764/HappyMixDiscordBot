import { Icon } from '@/components/Icon';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { inputClass } from '@/plan/parts';
import { item, itemPicture } from './event';

export const Search = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <div className="relative">
    <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-subtle" />
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(inputClass, 'pl-10')}
    />
  </div>
);

/** An item, or its first letter where the game's site has no picture of it. */
export function ItemPicture({ item: key }: { item: string }) {
  const url = itemPicture(key);
  const { name } = item(key);
  return url ? (
    <Pick name={name} url={url} className="h-8 w-11" />
  ) : (
    <span
      title={name}
      className="grid h-8 w-11 shrink-0 place-items-center rounded-[3px] bg-surface-2 text-caption text-text-subtle"
    >
      {name[0]}
    </span>
  );
}
