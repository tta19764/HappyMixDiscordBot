import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ExactItem, InventorySteamAccount, ItemFacet, ItemPage, SteamItem } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { GameName } from '@/components/Logos';
import { Sheet } from '@/components/Sheet';
import { Button, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { type AlertFor, AlertSheet } from './AlertSheet';
import {
  gameNames,
  games,
  type ItemChoice,
  isNarrowed,
  mainFilters,
  orders,
  states,
  tagsOf,
  toggleTag,
} from './filter';
import { ItemSheet } from './ItemSheet';
import { MainFilters } from './MainFilters';
import { floatText, ItemPicture, marketLink, useMoney } from './parts';

/** Of each there is one, so the value is the price. */
const pickerOrders = ['value', 'cheap', 'name'] as const;

interface Props {
  query: UseInfiniteQueryResult<InfiniteData<ItemPage>>;
  choice: ItemChoice;
  change: (next: ItemChoice) => void;
  /** Choosing an item for a price alert, from all that are known: nothing about who has how many. */
  picker?: boolean;
  owner?: InventorySteamAccount[];
}

/** Items with a search and Steam's own filters. */
export function ItemBrowser({ query, choice, change, picker, owner }: Props) {
  const t = useText();
  const { format } = useServer();
  const [open, setOpen] = useState(false);
  const [alert, setAlert] = useState<AlertFor>();
  const [shown, setShown] = useState<SteamItem>();
  const [first] = query.data?.pages ?? [];
  const facets = first?.facets ?? [];
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const picked = tagsOf(choice).length + Number(Boolean(choice.show)) + Number(Boolean(choice.min));
  const main = choice.game ? mainFilters[choice.game] : [];
  const filters = (
    <Filters
      facets={facets.filter(({ category }) => !main.includes(category))}
      choice={choice}
      change={change}
      picker={picker}
    />
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {picker && (
          <Segments
            label={t('Inv_Game')}
            value={choice.game ?? 'all'}
            onChange={(game) => change({ ...choice, game: game === 'all' ? undefined : game, tags: undefined })}
            options={[
              { value: 'all' as const, label: t('Inv_All') },
              ...games.map((game) => ({ value: game, label: <GameName game={game} name={gameNames[game]} /> })),
            ]}
          />
        )}
        {choice.game === 'cs2' && !picker && (
          <Segments
            label={t('Inv_PricesFrom')}
            value={choice.prices ?? 'steam'}
            onChange={(prices) => change({ ...choice, prices: prices === 'steam' ? undefined : prices })}
            options={[
              { value: 'steam', label: 'Steam' },
              { value: 'csFloat', label: 'CSFloat' },
            ]}
          />
        )}
        <div className="flex min-w-0 flex-1 basis-72 gap-3 md:justify-end">
          <Search choice={choice} change={change} />
          <select
            value={choice.sort ?? 'value'}
            onChange={(event) => {
              const sort = orders.find((order) => order === event.target.value);
              change({ ...choice, sort: sort === 'value' ? undefined : sort });
            }}
            aria-label={t('Mg_Sort')}
            className={cn(inputClass, 'w-auto max-w-40 shrink-0')}
          >
            {(picker ? pickerOrders : orders).map((order) => (
              <option key={order} value={order}>
                {t(picker && order === 'value' ? 'Inv_Sort_price' : `Inv_Sort_${order}`)}
              </option>
            ))}
          </select>
        </div>
        <Button className="w-full lg:hidden" onClick={() => setOpen(true)}>
          <Icon name="settings" />
          {t('Inv_Filters')}
          {picked > 0 && <span className="text-text-subtle">{picked}</span>}
        </Button>
      </div>
      {choice.game && first && (
        <MainFilters
          key={choice.game}
          facets={facets}
          choice={choice}
          change={change}
          picker={picker}
          currency={first.money.shown}
        />
      )}
      <Chosen facets={facets} choice={choice} change={change} />
      <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside aria-label={t('Inv_Filters')} className="max-lg:hidden">
          {filters}
        </aside>
        <div className="min-w-0">
          <Loaded query={query} skeleton="h-120">
            {() =>
              items.length === 0 ? (
                <Empty
                  title={t(isNarrowed(choice) ? 'Inv_NoMatch' : picker ? 'Inv_PickEmpty' : 'Inv_ItemsEmpty')}
                  body={isNarrowed(choice) ? undefined : t(picker ? 'Inv_PickEmptyBody' : 'Inv_ItemsEmptyBody')}
                />
              ) : (
                <div className={cn('transition-opacity duration-180', query.isPlaceholderData && 'opacity-60')}>
                  {choice.prices === 'csFloat' && first?.prices === 'steam' && !query.isPlaceholderData && (
                    <p className="mb-3 text-small text-text-muted">{t('Inv_CsFloatMissing')}</p>
                  )}
                  {first && <Summary page={first} picker={picker} />}
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] md:gap-4">
                    {items.map((item) => (
                      <li key={`${item.game}-${item.exact?.id ?? item.marketName}`} className="flex min-w-0">
                        <ItemCard
                          item={item}
                          currency={first?.money.shown ?? 'usd'}
                          picker={picker}
                          game={Boolean(choice.game)}
                          picked={tagsOf(choice)}
                          onLook={() => setShown(item)}
                          onTag={(tag) => change(toggleTag(choice, item.game, tag))}
                          // Alerts watch Steam's price, so CSFloat's isn't offered as a start.
                          onAlert={() => setAlert(first?.prices === 'csFloat' ? { ...item, price: null } : item)}
                        />
                      </li>
                    ))}
                  </ul>
                  {query.hasNextPage && (
                    <Button
                      className="mt-4 w-full"
                      busy={query.isFetchingNextPage}
                      onClick={() => void query.fetchNextPage()}
                    >
                      {t('Mg_More')}
                      <span className="font-normal text-text-subtle">
                        {format.number((first?.kinds ?? 0) - items.length)}
                      </span>
                    </Button>
                  )}
                </div>
              )
            }
          </Loaded>
        </div>
      </div>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t('Inv_Filters')}
        footer={
          <Button variant="primary" className="w-full" onClick={() => setOpen(false)}>
            {t.count('Inv_ShowKinds', first?.kinds ?? 0)}
          </Button>
        }
      >
        {filters}
      </Sheet>
      {shown && first && (
        <ItemSheet
          item={shown}
          money={first.money}
          prices={first.prices}
          owner={owner}
          close={() => setShown(undefined)}
        />
      )}
      {alert && first && <AlertSheet item={alert} money={first.money} close={() => setAlert(undefined)} />}
    </>
  );
}

function Summary({ page, picker }: { page: ItemPage; picker?: boolean }) {
  const t = useText();
  const money = useMoney(page.money.shown);
  // CSFloat's list has every copy on its own, so there are no kinds to count.
  const kinds = page.prices === 'csFloat' ? [] : [t.count('Inv_Kinds', page.kinds)];
  return (
    <p className="mb-3 text-small text-text-muted" aria-live="polite">
      {picker
        ? t.count('Inv_Kinds', page.kinds)
        : [...kinds, t.count('Inv_Pieces', page.pieces), money.sum(page.total)].join(' · ')}
    </p>
  );
}

function Search({ choice, change }: Pick<Props, 'choice' | 'change'>) {
  const t = useText();
  const [text, setText] = useState(choice.q ?? '');
  const wanted = useDebounced(text.trim(), 300) || undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only typing changes the search, not the other filters.
  useEffect(() => {
    if (wanted !== choice.q) change({ ...choice, q: wanted });
  }, [wanted]);
  return (
    <input
      type="search"
      value={text}
      onChange={(event) => setText(event.target.value)}
      maxLength={100}
      aria-label={t('Inv_Find')}
      placeholder={t('Inv_Find')}
      className={cn(inputClass, 'md:max-w-72')}
    />
  );
}

/** What the list is narrowed to; pressing one takes it away. */
function Chosen({ facets, choice, change }: { facets: ItemFacet[] } & Pick<Props, 'choice' | 'change'>) {
  const t = useText();
  const { game } = choice;
  if (!choice.show && !choice.min && !choice.tags) return null;
  const labelOf = (tag: string) => {
    const [category, value] = [tag.slice(0, tag.indexOf(':')), tag.slice(tag.indexOf(':') + 1)];
    const facet = facets.find((item) => item.category === category);
    return facet?.values.find((item) => item.value === value)?.label ?? value;
  };
  const chips: [string, string, ItemChoice][] = [
    ...(choice.show
      ? [['show', t(`Inv_Show_${choice.show}`), { ...choice, show: undefined }] as [string, string, ItemChoice]]
      : []),
    ...(choice.min ? [['min', `≥ ${choice.min}`, { ...choice, min: undefined }] as [string, string, ItemChoice]] : []),
    ...(game
      ? tagsOf(choice).map((tag): [string, string, ItemChoice] => [tag, labelOf(tag), toggleTag(choice, game, tag)])
      : []),
  ];
  return (
    <ul aria-label={t('Inv_Active')} className="mb-4 flex flex-wrap gap-2">
      {chips.map(([key, label, next]) => (
        <li key={key}>
          <Button className="min-h-8 px-3" aria-label={t('Inv_Without', label)} onClick={() => change(next)}>
            {label}
            <Icon name="close" className="size-4" />
          </Button>
        </li>
      ))}
      <li>
        <Button
          variant="quiet"
          className="min-h-8 px-3"
          onClick={() => change({ ...choice, show: undefined, min: undefined, tags: undefined })}
        >
          {t('Inv_Clear')}
        </Button>
      </li>
    </ul>
  );
}

function Filters({ facets, choice, change, picker }: { facets: ItemFacet[] } & Omit<Props, 'query'>) {
  const t = useText();
  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        {!picker && (
          <Field label={t('Ev_Show')}>
            <select
              value={choice.show ?? 'all'}
              onChange={(event) => {
                const show = states.find((state) => state === event.target.value);
                change({ ...choice, show: show === 'all' ? undefined : show });
              }}
              className={inputClass}
            >
              {states.map((state) => (
                <option key={state} value={state}>
                  {t(`Inv_Show_${state}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <MinPrice key={choice.min} choice={choice} change={change} />
      </Card>
      {!choice.game && <p className="px-1 text-small text-text-subtle">{t(picker ? 'Inv_PickGame' : 'Inv_PickTab')}</p>}
      {facets.map((facet) => (
        <Facet key={`${choice.game}-${facet.category}`} facet={facet} choice={choice} change={change} />
      ))}
    </div>
  );
}

function MinPrice({ choice, change }: Pick<Props, 'choice' | 'change'>) {
  const t = useText();
  const [min, setMin] = useState(choice.min?.toString() ?? '');
  const save = () => {
    const value = Number(min.replace(',', '.'));
    const next = value > 0 ? value : undefined;
    if (next !== choice.min) change({ ...choice, min: next });
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Field label={t('Inv_Min')}>
        <input
          value={min}
          onChange={(event) => setMin(event.target.value)}
          onBlur={save}
          inputMode="decimal"
          maxLength={12}
          placeholder="0"
          className={inputClass}
        />
      </Field>
    </form>
  );
}

function Facet({ facet, choice, change }: { facet: ItemFacet } & Pick<Props, 'choice' | 'change'>) {
  const t = useText();
  const { format } = useServer();
  const [text, setText] = useState('');
  const picked = tagsOf(choice);
  const { game } = choice;
  const chosen = facet.values.filter(({ value }) => picked.includes(`${facet.category}:${value}`)).length;
  const search = text.trim().toLocaleLowerCase();
  return (
    <details
      open={chosen > 0 || facet.values.length <= 8}
      className="group rounded-card border border-border bg-surface"
    >
      <summary className="icon-host flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-card px-3 font-medium hover:bg-hover">
        <span className="flex-1">{facet.label}</span>
        {chosen > 0 && <span className="text-small text-text-subtle">{chosen}</span>}
        <Icon
          name="chevron"
          className="text-text-subtle group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-180"
        />
      </summary>
      <div className="border-t border-border p-2">
        {facet.values.length > 8 && (
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={t('Inv_FindIn', facet.label)}
            placeholder={t('Inv_FindIn', facet.label)}
            className={cn(inputClass, 'mb-1')}
          />
        )}
        <ul className="max-h-72 overflow-y-auto overscroll-contain">
          {facet.values
            .filter(({ label }) => label.toLocaleLowerCase().includes(search))
            .map(({ value, label, count, color }) => (
              <li key={value}>
                <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-control px-1.5 text-small hover:bg-hover max-md:min-h-11">
                  <input
                    type="checkbox"
                    checked={picked.includes(`${facet.category}:${value}`)}
                    onChange={() => game && change(toggleTag(choice, game, `${facet.category}:${value}`))}
                    className="size-4 shrink-0 accent-brand"
                  />
                  {color && (
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: `#${color}` }}
                    />
                  )}
                  <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
                  <span className="text-text-subtle tabular-nums">{format.number(count)}</span>
                </label>
              </li>
            ))}
        </ul>
      </div>
    </details>
  );
}

function ItemCard({
  item,
  currency,
  picker,
  game,
  picked,
  onLook,
  onTag,
  onAlert,
}: {
  item: SteamItem;
  currency: ItemPage['money']['shown'];
  picker?: boolean;
  /** The list is of one game, so the cards needn't say it. */
  game?: boolean;
  picked: string[];
  onLook: () => void;
  onTag: (tag: string) => void;
  onAlert: () => void;
}) {
  const t = useText();
  const { format } = useServer();
  const money = useMoney(currency);
  const several = !picker && item.count > 1;
  return (
    <Card className="flex w-full flex-col overflow-hidden">
      <div className="relative">
        <button
          type="button"
          aria-label={t('Inv_LookAt', item.name)}
          onClick={onLook}
          className="block w-full transition-opacity duration-120 hover:opacity-85"
        >
          <ItemPicture item={item} className="aspect-4/3 w-full" />
        </button>
        {several && (
          <span className="pointer-events-none absolute top-2 left-2 rounded-control border border-border bg-surface px-1.5 text-small font-semibold">
            ×{format.number(item.count)}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div>
          <h2 className="font-medium wrap-anywhere">{marketLink(item)}</h2>
          {!game && <p className="text-caption text-text-subtle">{gameNames[item.game]}</p>}
          {item.exact && <Identity exact={item.exact} />}
        </div>
        {item.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {item.tags.map(({ category, value, label }) => (
              <li key={category}>
                <button
                  type="button"
                  aria-pressed={picked.includes(`${category}:${value}`)}
                  title={t('Inv_Only', label)}
                  onClick={() => onTag(`${category}:${value}`)}
                  className="rounded-control border border-border px-1.5 py-0.5 text-left text-caption text-text-muted transition-colors duration-120 hover:border-border-hover hover:text-text aria-pressed:border-brand aria-pressed:text-text max-md:min-h-8"
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto flex items-end gap-2">
          <p className="min-w-0 flex-1">
            {item.price === null ? (
              <span className="text-small text-text-subtle">
                {t(item.sellable ? 'Inv_NoPrice' : 'Inv_NotSellable')}
              </span>
            ) : (
              <>
                <b className="block font-semibold tabular-nums">{money.price(several ? item.total : item.price)}</b>
                {several && (
                  <span className="text-caption text-text-subtle">{t('Inv_Each', money.price(item.price))}</span>
                )}
              </>
            )}
          </p>
          {item.sellable && (
            <IconButton
              label={t(item.hasAlert ? 'Inv_ChangeAlertFor' : 'Inv_AlertFor', item.name)}
              onClick={onAlert}
              className={cn(item.hasAlert && 'border-mint bg-mint-tint text-mint')}
            >
              <Icon name="bell" />
            </IconButton>
          )}
        </div>
      </div>
    </Card>
  );
}

/** What tells the item from others of its kind. */
function Identity({ exact: { wear, pattern, attached } }: { exact: ExactItem }) {
  const t = useText();
  const pictures = attached.filter((item) => item.imageUrl);
  return (
    <>
      {wear !== null && (
        <p className="text-caption text-text-subtle tabular-nums">
          {t('Inv_Float', floatText(wear))}
          {pattern !== null && ` · ${t('Inv_Pattern', String(pattern))}`}
        </p>
      )}
      {pictures.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-1">
          {pictures.map((item, index) => (
            <img
              // biome-ignore lint/suspicious/noArrayIndexKey: the same sticker can be there several times, and none move.
              key={index}
              src={item.imageUrl ?? undefined}
              alt={item.name}
              title={item.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-7 w-9 object-contain"
            />
          ))}
        </p>
      )}
    </>
  );
}
