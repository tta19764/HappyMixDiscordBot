import { createContext, type ReactNode, use, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Check, Empty, inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { whyMore } from './advice';
import { counted } from './assembly';
import {
  abilities,
  abilityPicture,
  type Changed,
  firstFilter,
  type Hero,
  heroesFor,
  heroOf,
  heroPicture,
  item,
  itemPicture,
  type Kind,
  kinds,
  type Run,
  type Souvenir,
  say,
  souvenirOf,
  souvenirPicture,
} from './event';

export interface HeroProps {
  hero: Hero;
  run: Run;
  onChange: (run: Run) => void;
}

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
export function ItemPicture({ item: key, className }: { item: string; className?: string }) {
  const t = useText();
  return (
    <Picture name={say(item(key).name, t.language)} url={itemPicture(key)} className={cn('h-8 w-11', className)} />
  );
}

/** Opens the window about an item, from wherever it is shown. */
export const ShowItem = createContext<(key: string) => void>(() => {});

/** An item to press: its picture, or what is inside. */
export function ItemButton({
  item: key,
  had,
  className,
  children,
}: {
  item: string;
  /** It is bought. */
  had?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const t = useText();
  const show = use(ShowItem);
  return (
    <button
      type="button"
      aria-label={children ? undefined : t('De_AboutItem', say(item(key).name, t.language))}
      data-had={had || undefined}
      onClick={() => show(key)}
      className={cn('shrink-0 rounded-[3px] transition-opacity duration-120 hover:opacity-80', className)}
    >
      {children ?? <ItemPicture item={key} />}
    </button>
  );
}

/** What an item is built of, as pictures to press. */
export const PartsOf = ({ item: key }: { item: string }) => (
  <span className="flex flex-wrap items-center gap-x-1.5">
    {counted(item(key).parts).map(({ key: part, count }, index) => (
      <span key={part} className="flex items-center gap-1.5 text-caption text-text-subtle">
        {index > 0 && '+'}
        <ItemButton item={part} className="py-1.5" />
        {count > 1 && `×${count}`}
      </span>
    ))}
  </span>
);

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

/** Why a thing is more frequent than usual: the souvenirs that made it so. */
export function Raised({ thing }: { thing: Changed & { share: number } }) {
  const t = useText();
  const why = whyMore(thing, t, t.language);
  return (
    why && (
      <p className="flex items-center gap-2 text-small text-mint">
        <SouvenirPicture souvenir={souvenirOf(thing.by?.[0] ?? '')} className="h-6 w-8.5" />
        <span className="min-w-0">{why}</span>
      </p>
    )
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

/** Marks something as already there. */
export function Have({ name, onClick }: { name: string; onClick: () => void }) {
  const t = useText();
  return (
    <IconButton label={`${t('De_Have')}: ${name}`} onClick={onClick} className="shrink-0 rounded-full">
      <Icon name="check" />
    </IconButton>
  );
}

export function Drop({ name, onClick }: { name: string; onClick: () => void }) {
  const t = useText();
  return (
    <IconButton label={t('De_TeamRemove', name)} onClick={onClick} className="shrink-0 border-transparent">
      <Icon name="close" />
    </IconButton>
  );
}

/** A price in the event's gold. */
export function Gold({ value, was }: { value: number; was?: boolean }) {
  const { format } = useServer();
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 align-bottom font-semibold whitespace-nowrap tabular-nums',
        was && 'text-small font-normal text-text-subtle line-through',
      )}
    >
      {!was && <Icon name="coin" className="size-4 text-c-amber" />}
      {format.number(value)}
    </span>
  );
}

/** Points for upgrades. */
export function Points({ value }: { value: number }) {
  const t = useText();
  return (
    <span className="inline-flex items-center gap-1 align-bottom font-semibold whitespace-nowrap tabular-nums">
      <Icon name="points" className="size-4 text-c-violet" />
      {t.count('De_Points', value)}
    </span>
  );
}

/** A button that opens a list with a search in it. */
export function Chooser({
  title,
  find,
  button,
  className,
  children,
}: {
  title: string;
  /** What the search is for. */
  find: string;
  button?: ReactNode;
  className?: string;
  children: (search: string, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const change = (next: boolean) => {
    setOpen(next);
    setSearch('');
  };
  return (
    <>
      <Button className={className} onClick={() => change(true)}>
        {button ?? (
          <>
            <Icon name="plus" />
            {title}
          </>
        )}
      </Button>
      <Sheet open={open} onOpenChange={change} title={title}>
        <div className="sticky top-0 z-10 bg-surface pb-3">
          <Search label={find} value={search} onChange={setSearch} />
        </div>
        {children(search, () => change(false))}
      </Sheet>
    </>
  );
}

export interface Option {
  key: string;
  name: string;
  picture?: ReactNode;
  text?: string;
  aside?: ReactNode;
}

/** The lines of a chooser: a picture, a name and what it does. */
export function Options({
  options,
  chosen,
  onChoose,
}: {
  options: Option[];
  chosen?: string | readonly string[];
  onChoose: (key: string) => void;
}) {
  const t = useText();
  if (options.length === 0) return <Empty title={t('De_NoArena')} body={t('De_NoArenaBody')} />;
  return (
    <ul className="space-y-1.5">
      {options.map(({ key, name, picture, text, aside }) => (
        <li key={key}>
          <button
            type="button"
            aria-pressed={typeof chosen === 'string' ? key === chosen : Boolean(chosen?.includes(key))}
            aria-label={name}
            onClick={() => onChoose(key)}
            className="flex min-h-14 w-full items-center gap-3 rounded-control border border-border px-3 py-2 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand"
          >
            {picture}
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{name}</span>
              {text && <span className="line-clamp-3 text-small text-text-muted">{text}</span>}
            </span>
            {aside}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Portraits of the heroes, found by name, by an item of the build, by kind or by price. */
export function HeroChooser({ run, onChoose }: { run: Run; onChoose: (hero: string) => void }) {
  const t = useText();
  const { format } = useServer();
  const [filter, setFilter] = useState(firstFilter);
  return (
    <Chooser
      title={t('De_OtherHero')}
      find={t('De_FindHero')}
      button={
        <>
          <Icon name="search" />
          {t('De_OtherHero')}
        </>
      }
    >
      {(search, close) => {
        const found = heroesFor({ ...filter, search }, run.level);
        return (
          <div className="space-y-3">
            <Segments
              fill
              label={t('De_Kind')}
              value={filter.kind}
              options={[
                { value: 'all' as const, label: t('De_KindAll') },
                ...(Object.keys(kinds) as Kind[]).map((kind) => ({ value: kind, label: t(kinds[kind]) })),
              ]}
              onChange={(kind) => setFilter({ ...filter, kind })}
            />
            <Check
              label={t('De_Free')}
              checked={filter.free}
              onChange={(event) => setFilter({ ...filter, free: event.target.checked })}
            />
            {found.length > 0 ? (
              <>
                <p className="text-caption text-text-subtle">{t('De_HeroesHint')}</p>
                <ul className="grid grid-cols-3 gap-2">
                  {found.map(({ key, winRate }) => (
                    <li key={key}>
                      <HeroButton
                        hero={key}
                        chosen={run.hero === key}
                        note={`${format.number(winRate)}%`}
                        onClick={() => {
                          onChoose(key);
                          close();
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Empty title={t('De_NoHero')} body={t('De_NoHeroBody')} />
            )}
          </div>
        );
      }}
    </Chooser>
  );
}
