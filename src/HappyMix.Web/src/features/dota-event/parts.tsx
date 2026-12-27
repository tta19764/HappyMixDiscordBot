import { Icon } from '@/components/Icon';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass } from '@/plan/parts';
import {
  abilities,
  abilityPicture,
  heroOf,
  heroPicture,
  item,
  itemPicture,
  type Souvenir,
  say,
  souvenirPicture,
} from './event';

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
  const t = useText();
  return <Picture name={say(item(key).name, t.language)} url={itemPicture(key)} className="h-8 w-11" />;
}

/** A skill of a hero. */
export function AbilityPicture({ ability: key }: { ability: string }) {
  const t = useText();
  const name = abilities[key]?.name ?? key;
  return <Picture name={say(name, t.language)} url={abilityPicture(key)} className="size-10" />;
}

export function SouvenirPicture({ souvenir, className }: { souvenir: Souvenir; className?: string }) {
  const t = useText();
  return (
    <Picture
      name={say(souvenir.name, t.language)}
      url={souvenirPicture(souvenir)}
      className={cn('h-10 w-14', className)}
    />
  );
}

const Picture = ({ name, url, className }: { name: string; url: string | null; className: string }) =>
  url ? (
    <Pick name={name} url={url} className={className} />
  ) : (
    <span
      title={name}
      className={cn(
        'grid shrink-0 place-items-center rounded-[3px] bg-surface-2 text-caption text-text-subtle',
        className,
      )}
    >
      {name[0]}
    </span>
  );

/** A hero to press: chosen or not. */
export const HeroButton = ({
  hero,
  chosen,
  note,
  disabled,
  onClick,
}: {
  hero: string;
  chosen: boolean;
  note?: string;
  disabled?: boolean;
  onClick: () => void;
}) => {
  const { name } = heroOf(hero);
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={chosen}
      disabled={disabled}
      onClick={onClick}
      className="w-full overflow-hidden rounded-control border border-border bg-surface-2 text-left transition-[border-color,transform,opacity] duration-120 hover:border-border-hover disabled:pointer-events-none disabled:opacity-45 aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand motion-safe:active:scale-97"
    >
      <Pick name={name} url={heroPicture(hero)} className="aspect-video h-auto w-full rounded-none" />
      <span className="block truncate px-2 pt-1 text-caption font-medium">{name}</span>
      <span className="block px-2 pb-1 text-caption text-text-muted tabular-nums">{note}</span>
    </button>
  );
};
