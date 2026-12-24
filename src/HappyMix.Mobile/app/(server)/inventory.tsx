import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import {
  type InventoryCurrency,
  type InventoryGame,
  type InventorySummary,
  type ItemAlert,
  type ItemAlerts,
  type ItemChange,
  type ItemChanges,
  type ItemPage,
  type MoneyIn,
  removeItemAlert,
  restoreItemAlert,
  type SteamItem,
  saveCurrency,
  saveItemAlert,
  shareInventory,
  type ValueDay,
} from '@/api/generated';
import {
  axis,
  gameNames,
  games,
  type ItemChoice,
  isNarrowed,
  mainFilters,
  orders,
  states,
  tagsOf,
} from '@/inventory/filter';
import { useChange } from '../../src/changes';
import { noon, symbols } from '../../src/format';
import { Checks } from '../../src/inventory/Checks';
import { TradeButtons, TradeLinks } from '../../src/inventory/Trade';
import { Select } from '../../src/pickers';
import { ItemPicture, visit } from '../../src/pictures';
import type { ChangeChoice } from '../../src/queries';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Bar,
  Button,
  Card,
  Empty,
  Facts,
  IconButton,
  Input,
  Loaded,
  PersonRow,
  Rows,
  Screen,
  Section,
  Segments,
  Sheet,
  Toggle,
  Txt,
} from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

const tabs = {
  overview: 'Grp_Overview',
  items: 'Inv_AllItems',
  cs2: 'Inv_Cs2',
  dota2: 'Inv_Dota2',
  changes: 'Inv_Changes',
  alerts: 'Inv_Alerts',
  board: 'Inv_Board',
  accounts: 'Inv_Checks',
} as const;
type Tab = keyof typeof tabs;
const inventoryParts = [['inventory'], ['home'], ['notices']];
const currencies: InventoryCurrency[] = ['usd', 'eur', 'uah'];

export default function InventoryScreen() {
  const { member } = useLocalSearchParams<{ member?: string }>();
  // Someone else's opened from here starts anew.
  return <Inventory key={member} asked={member} />;
}

/** What one's CS2 and Dota 2 items are worth, or someone else's who shares it. */
function Inventory({ asked }: { asked: string | undefined }) {
  const t = useText();
  const { session, queries, person } = useServer();
  const { tab: first } = useLocalSearchParams<{ tab?: string }>();
  const member = asked === session.userId ? undefined : asked;
  const [tab, setTab] = useState<Tab>(first && first in tabs ? (first as Tab) : 'overview');
  const inventory = useQuery(queries.inventory(member));
  const shown = (Object.keys(tabs) as Tab[]).filter((key) => !member || !['alerts', 'board', 'accounts'].includes(key));
  return (
    <Screen onRefresh={inventory.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{member ? t('Inv_Of', person(member).name) : t('Inv_Title')}</Txt>
      <Segments value={tab} onChange={setTab} options={shown.map((value) => ({ value, label: t(tabs[value]) }))} />
      {tab === 'alerts' ? (
        <Alerts />
      ) : tab === 'board' ? (
        <Board />
      ) : (
        <Loaded query={inventory}>
          {(summary) =>
            summary.accounts.length === 0 ? (
              <>
                <Empty title={t('Inv_NoSteam')} body={summary.isMine ? t('Inv_NoSteamBody') : undefined} />
                {summary.isMine && (
                  <Button icon="links" onPress={() => router.push('/accounts')}>
                    {t('Mg_LinkSteam')}
                  </Button>
                )}
              </>
            ) : tab === 'accounts' ? (
              <Checks accounts={summary.accounts} />
            ) : tab === 'changes' ? (
              <Changes member={member} />
            ) : tab === 'overview' ? (
              <Overview summary={summary} member={member} open={setTab} />
            ) : (
              <Items key={tab} member={member} game={tab === 'items' ? undefined : tab} />
            )
          }
        </Loaded>
      )}
      {inventory.data && <PriceNote money={inventory.data.money} />}
    </Screen>
  );
}

function PriceNote({ money }: { money: MoneyIn }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Txt size="caption" tone="subtle">
      {[
        t('Inv_PriceNote'),
        money.ratesAt
          ? t('Inv_RatesNote', format.dayMonth(money.ratesAt))
          : money.chosen !== money.shown && t('Inv_RatesMissing'),
      ]
        .filter(Boolean)
        .join(' ')}
    </Txt>
  );
}

const toneOf = (value: number | null) => (value ? (value > 0 ? 'mint' : 'danger') : 'muted');

function Overview({
  summary,
  member,
  open,
}: {
  summary: InventorySummary;
  member: string | undefined;
  open: (tab: Tab) => void;
}) {
  const t = useText();
  const { server, queries, format } = useServer();
  const { shown, chosen } = summary.money;
  const { data: changes } = useQuery(queries.itemChanges(member, { days: 7, sort: 'money' }));
  const currency = useChange<InventoryCurrency>({
    parts: [['inventory'], ['home']],
    send: (value) => saveCurrency({ path: { guildId: server.id }, body: { currency: value }, throwOnError: true }),
  });
  return (
    <>
      <Card style={{ gap: 12 }}>
        <View>
          <Txt size="small" tone="muted">
            {t('Inv_Total')}
          </Txt>
          <Txt size="title">{format.money(summary.total, shown)}</Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['day', 'week', 'month'] as const).map((period) => {
            const value = summary.changes[period];
            return (
              <View key={period} style={{ flex: 1 }}>
                <Txt size="caption" tone="subtle">
                  {t(({ day: 'Inv_Day', week: 'Inv_Week', month: 'Inv_Month' } as const)[period])}
                </Txt>
                <Txt size="small" bold tone={toneOf(value)}>
                  {value === null ? '—' : format.money(value, shown, true)}
                </Txt>
              </View>
            );
          })}
        </View>
        <Segments
          value={currency.isPending ? currency.variables : chosen}
          onChange={(value) => currency.mutate(value)}
          options={currencies.map((value) => ({ value, label: `${symbols[value]} ${value.toUpperCase()}` }))}
        />
      </Card>
      {member && <TradeButtons accounts={summary.accounts} />}
      {games.map((game) => (
        <Pressable key={game} accessibilityRole="button" onPress={() => open(game)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Txt bold>{gameNames[game]}</Txt>
              <Txt size="small" tone="subtle">
                {t.count('Inv_Pieces', game === 'cs2' ? summary.cs2Items : summary.dota2Items)}
              </Txt>
            </View>
            <Txt size="heading">{format.money(summary[game], shown)}</Txt>
          </Card>
        </Pressable>
      ))}
      {summary.unpriced > 0 && (
        <Txt size="small" tone="muted">
          {t.count('Inv_Unpriced', summary.unpriced)}
        </Txt>
      )}
      <Chart days={summary.history} currency={shown} />
      {changes && changes.rose + changes.fell > 0 && (
        <>
          <Txt size="heading">{t('Inv_ChangesWeek')}</Txt>
          <Sides changes={changes} max={3} />
          <Button onPress={() => open('changes')}>{t('Inv_AllChanges')}</Button>
        </>
      )}
      <Section title={t('Inv_Best')}>
        {summary.best.length === 0 && <Txt tone="muted">{t('Inv_ItemsEmptyBody')}</Txt>}
        {summary.best.map((item) => (
          <ItemRow key={`${item.game}-${item.marketName}`} item={item} note={gameNames[item.game]}>
            <Txt bold>{format.price(item.total, shown)}</Txt>
          </ItemRow>
        ))}
        <Button onPress={() => open('items')}>{t('Inv_AllItems')}</Button>
      </Section>
      {summary.isMine && (
        <>
          <Section title={t('Inv_Who')}>
            <ShareToggle shares={summary.sharesValue} />
          </Section>
          <TradeLinks accounts={summary.accounts} shares={summary.sharesValue} />
        </>
      )}
    </>
  );
}

function useShare() {
  const { server, queries } = useServer();
  return useChange<boolean>({
    parts: [['inventory'], ['members'], ['cards']],
    send: (shares) => shareInventory({ path: { guildId: server.id }, body: { shares }, throwOnError: true }),
    show: (shares, set) => {
      set(queries.inventory(), (summary) => ({ ...summary, sharesValue: shares }));
      set(queries.inventoryBoard, (board) => ({ ...board, shares }));
    },
  });
}

function ShareToggle({ shares }: { shares: boolean }) {
  const t = useText();
  const share = useShare();
  return (
    <Toggle
      label={t('Inv_Share')}
      hint={t('Inv_ShareHint')}
      value={shares}
      disabled={share.isPending}
      onChange={(on) => share.mutate(on)}
    />
  );
}

const chartHeight = 140;

/** The value day by day. The scale starts near the lowest value, so the line shows changes, not sizes. */
function Chart({ days, currency }: { days: ValueDay[]; currency: InventoryCurrency }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [view, setView] = useState<'total' | 'cs2' | 'dota2'>('total');
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last || days.length < 2)
    return (
      <Section title={t('Inv_History')}>
        <Txt tone="muted">{t('Inv_HistoryEmpty')}</Txt>
      </Section>
    );
  const { from, to } = axis(days.map((item) => item[view]));
  const line = days
    .map((item, index) => `${(index / (days.length - 1)) * 100},${100 - ((item[view] - from) / (to - from)) * 100}`)
    .join(' ');
  const ends = (left: string, right: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Txt size="caption" tone="subtle">
        {left}
      </Txt>
      <Txt size="caption" tone="subtle">
        {right}
      </Txt>
    </View>
  );
  return (
    <Section title={t('Inv_History')}>
      <Segments
        value={view}
        onChange={setView}
        options={[
          { value: 'total', label: t('Inv_All') },
          { value: 'cs2', label: 'CS2' },
          { value: 'dota2', label: 'Dota 2' },
        ]}
      />
      <View
        accessible
        accessibilityLabel={`${t('Inv_History')}: ${format.money(first[view], currency)} – ${format.money(last[view], currency)}`}
        style={{ gap: 4 }}
      >
        <Txt size="caption" tone="subtle">
          {format.money(to, currency)}
        </Txt>
        <View style={{ height: chartHeight, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border }}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Polyline
              points={line}
              fill="none"
              stroke={colors.mint}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </Svg>
        </View>
        <Txt size="caption" tone="subtle">
          {format.money(from, currency)}
        </Txt>
        {ends(format.dayShortMonth(noon(first.day)), format.dayShortMonth(noon(last.day)))}
      </View>
    </Section>
  );
}

function ItemRow({ item, note, children }: { item: SteamItem; note: string; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => visit(item.url)}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}
    >
      <ItemPicture item={item} />
      <View style={{ flex: 1 }}>
        <Txt size="small" bold>
          {`${item.name}${item.count > 1 ? ` ×${item.count}` : ''}`}
        </Txt>
        <Txt size="caption" tone="subtle">
          {note}
        </Txt>
      </View>
      <View style={{ alignItems: 'flex-end' }}>{children}</View>
    </Pressable>
  );
}

const marketOrders = ['value', 'cheap', 'name'] as const;
const periods = ['1', '7', '30'] as const;

/** Which items became more or less expensive, and by how much. */
function Changes({ member }: { member: string | undefined }) {
  const t = useText();
  const { queries, format } = useServer();
  const [choice, setChoice] = useState<ChangeChoice>({ days: 7, sort: 'money' });
  const query = useQuery(queries.itemChanges(member, choice));
  return (
    <>
      <Segments
        value={String(choice.days) as (typeof periods)[number]}
        onChange={(days) => setChoice({ ...choice, days: Number(days) })}
        options={periods.map((value) => ({ value, label: t(`Inv_ChangesAgo_${value}`) }))}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Select
          label={t('Inv_Game')}
          value={choice.game ?? 'all'}
          onChange={(game) => setChoice({ ...choice, game: game === 'all' ? undefined : game })}
          options={[
            { value: 'all' as const, label: t('Inv_All') },
            ...games.map((value) => ({ value, label: gameNames[value] })),
          ]}
        />
        <Select
          label={t('Inv_ChangesSort')}
          value={choice.sort}
          onChange={(sort) => setChoice({ ...choice, sort })}
          options={(['money', 'percent'] as const).map((value) => ({ value, label: t(`Inv_ChangesSort_${value}`) }))}
        />
      </View>
      <Loaded query={query}>
        {(changes) => {
          const { up, down, rose, fell, same, keptSince } = changes;
          if (rose + fell + same === 0) return <Empty title={t('Inv_ChangesNone')} body={t('Inv_ChangesNoneBody')} />;
          const sum = (value: number) => format.price(value, changes.money.shown, true);
          return (
            <>
              <Card>
                <Facts
                  facts={[
                    [t('Inv_Rose'), sum(up)],
                    [t('Inv_Fell'), sum(down)],
                    [t('Inv_NetChange'), sum(up + down)],
                  ]}
                />
              </Card>
              {keptSince && (
                <Txt size="small" tone="muted">
                  {t('Inv_KeptSince', format.dayMonth(noon(keptSince)))}
                </Txt>
              )}
              <Sides changes={changes} />
              <Txt size="small" tone="subtle">
                {t('Inv_ChangesNote')}
              </Txt>
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/** The items that rose, then those that fell. */
function Sides({ changes, max }: { changes: ItemChanges; max?: number }) {
  const t = useText();
  const [all, setAll] = useState(false);
  const { risers, fallers, rose, fell, keptSince } = changes;
  const most = max ?? (all ? undefined : 10);
  return (
    <>
      {(
        [
          ['Inv_Rose', 'Inv_NoRose', risers, rose],
          ['Inv_Fell', 'Inv_NoFell', fallers, fell],
        ] as const
      ).map(([title, none, items, count]) => (
        <Section key={title} title={t(title)} aside={<Badge>{count}</Badge>}>
          {items.length === 0 && <Txt tone="muted">{t(none)}</Txt>}
          {items.slice(0, most).map((change) => (
            <ChangeRow
              key={`${change.item.game}-${change.item.marketName}`}
              change={change}
              currency={changes.money.shown}
              dated={keptSince !== null}
            />
          ))}
          {all && count > items.length && (
            <Txt size="small" tone="subtle">
              {t('Inv_ChangesTop', items.length, count)}
            </Txt>
          )}
        </Section>
      ))}
      {!max && !all && Math.max(risers.length, fallers.length) > 10 && (
        <Button onPress={() => setAll(true)}>{t('Inv_ChangesMore')}</Button>
      )}
    </>
  );
}

function ChangeRow({ change, currency, dated }: { change: ItemChange; currency: InventoryCurrency; dated: boolean }) {
  const t = useText();
  const { format } = useServer();
  const { item, before, now, total, percent, since } = change;
  const note = t('Inv_WasNow', format.price(before, currency), format.price(now, currency));
  return (
    <ItemRow item={item} note={dated ? `${note} · ${t('Inv_SinceDay', format.dayMonth(noon(since)))}` : note}>
      <Txt size="small" bold tone={toneOf(total)}>
        {format.price(total, currency, true)}
      </Txt>
      <Txt size="caption" tone={toneOf(total)}>
        {`${total > 0 ? '▲' : '▼'} ${format.number(Math.abs(percent), Math.abs(percent) < 10 ? 1 : 0)}%`}
      </Txt>
    </ItemRow>
  );
}

/** For an item nobody here has. */
function ByName({ onPick }: { onPick: (item: AlertFor) => void }) {
  const t = useText();
  const [game, setGame] = useState<InventoryGame>('cs2');
  const [name, setName] = useState('');
  const marketName = name.trim();
  return (
    <Section title={t('Inv_ByName')}>
      <Txt size="small" tone="muted">
        {t('Inv_ByNameHint')}
      </Txt>
      <Segments value={game} onChange={setGame} options={games.map((value) => ({ value, label: gameNames[value] }))} />
      <Input
        label={t('Inv_MarketName')}
        value={name}
        onChangeText={setName}
        maxLength={200}
        placeholder="AK-47 | Redline (Field-Tested)"
      />
      <Button
        icon="bell"
        disabled={!marketName}
        onPress={() => onPick({ game, marketName, name: marketName, imageUrl: null, price: null })}
      >
        {t('Inv_SetPrice')}
      </Button>
    </Section>
  );
}

/** Someone's items, or everything that is known on the market, to choose one for an alert. */
function Items({
  member,
  game: only,
  market,
}: {
  member: string | undefined;
  game: InventoryGame | undefined;
  market?: boolean;
}) {
  const t = useText();
  const { queries, format } = useServer();
  const [choice, setChoice] = useState<ItemChoice>({ game: only });
  const game = choice.game;
  const [text, setText] = useState('');
  const [alert, setAlert] = useState<AlertFor>();
  const q = useDebounced(text.trim()) || undefined;
  const wanted = { ...choice, q };
  const query = useInfiniteQuery(market ? queries.marketItems(wanted) : queries.inventoryItems(member, wanted));
  const [first] = query.data?.pages ?? [];
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const currency = first?.money.shown ?? 'usd';
  // CSFloat's list has every copy on its own, so there are no kinds to count.
  const summary = (page: ItemPage) =>
    [
      page.prices === 'steam' && t.count('Inv_Kinds', page.kinds),
      t.count('Inv_Pieces', page.pieces),
      format.money(page.total, page.money.shown),
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <>
      {market && (
        <Segments
          value={game ?? 'all'}
          onChange={(next) =>
            // Steam's tags belong to a game, so another one starts anew.
            setChoice({ sort: choice.sort, game: next === 'all' ? undefined : next })
          }
          options={[
            { value: 'all' as const, label: t('Inv_All') },
            ...games.map((value) => ({ value, label: gameNames[value] })),
          ]}
        />
      )}
      {game === 'cs2' && !market && (
        <Segments
          value={choice.prices ?? 'steam'}
          onChange={(prices) => setChoice({ ...choice, prices: prices === 'steam' ? undefined : prices })}
          options={[
            { value: 'steam', label: 'Steam' },
            { value: 'csFloat', label: 'CSFloat' },
          ]}
        />
      )}
      <Input label={t('Inv_Find')} value={text} onChangeText={setText} maxLength={100} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Select
          label={t('Mg_Sort')}
          value={choice.sort ?? 'value'}
          onChange={(sort) => setChoice({ ...choice, sort: sort === 'value' ? undefined : sort })}
          options={(market ? marketOrders : orders).map((value) => ({
            value,
            label: t(market && value === 'value' ? 'Inv_Sort_price' : `Inv_Sort_${value}`),
          }))}
        />
        {!market && (
          <Select
            label={t('Ev_Show')}
            value={choice.show ?? 'all'}
            onChange={(show) => setChoice({ ...choice, show: show === 'all' ? undefined : show })}
            options={states.map((value) => ({ value, label: t(`Inv_Show_${value}`) }))}
          />
        )}
        {game &&
          first?.facets
            .filter(({ category }) => mainFilters[game].includes(category))
            .map((facet) => {
              const own = `${facet.category}:`;
              const others = tagsOf(choice).filter((tag) => !tag.startsWith(own));
              return (
                <Select
                  key={facet.category}
                  label={facet.label}
                  value={tagsOf(choice).find((tag) => tag.startsWith(own)) ?? ''}
                  onChange={(tag) =>
                    setChoice({ ...choice, tags: (tag ? [...others, tag] : others).join(',') || undefined })
                  }
                  options={[
                    { value: '', label: `${facet.label}: ${t('Inv_All')}` },
                    ...facet.values.map((value) => ({ value: `${own}${value.value}`, label: value.label })),
                  ]}
                />
              );
            })}
      </View>
      <Loaded query={query}>
        {() =>
          items.length === 0 ? (
            <Empty
              title={t(isNarrowed(wanted) ? 'Inv_NoMatch' : market ? 'Inv_PickEmpty' : 'Inv_ItemsEmpty')}
              body={isNarrowed(wanted) ? undefined : t(market ? 'Inv_PickEmptyBody' : 'Inv_ItemsEmptyBody')}
            />
          ) : (
            <>
              {choice.prices === 'csFloat' && first?.prices === 'steam' && !query.isPlaceholderData && (
                <Txt size="small" tone="muted">
                  {t('Inv_CsFloatMissing')}
                </Txt>
              )}
              {first && !market && (
                <Txt size="small" tone="muted">
                  {summary(first)}
                </Txt>
              )}
              <Rows>
                {items.map((item) => (
                  <View
                    key={`${item.game}-${item.exact?.id ?? item.marketName}`}
                    style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingVertical: 8 }}
                  >
                    <View style={{ flex: 1 }}>
                      <ItemRow item={item} note={item.tags.map(({ label }) => label).join(' · ')}>
                        <Txt size="small" bold>
                          {item.price === null ? '—' : format.price(item.price, currency)}
                        </Txt>
                        {item.count > 1 && item.price !== null && (
                          <Txt size="caption" tone="subtle">
                            {format.price(item.total, currency)}
                          </Txt>
                        )}
                      </ItemRow>
                    </View>
                    {item.sellable ? (
                      <IconButton
                        icon="bell"
                        label={`${t('Inv_SetPrice')}: ${item.name}`}
                        // Alerts watch Steam's price, so CSFloat's isn't offered as a start.
                        onPress={() => setAlert(first?.prices === 'csFloat' ? { ...item, price: null } : item)}
                      />
                    ) : (
                      <View style={{ width: 12 }} />
                    )}
                  </View>
                ))}
              </Rows>
              {query.hasNextPage && (
                <Button busy={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()}>
                  {t('Mg_More')}
                </Button>
              )}
            </>
          )
        }
      </Loaded>
      {alert && first && <AlertSheet item={alert} money={first.money} close={() => setAlert(undefined)} />}
    </>
  );
}

/** The item an alert is for. A price or target in another currency is left out. */
interface AlertFor extends Pick<SteamItem, 'game' | 'marketName' | 'name' | 'imageUrl' | 'price'> {
  color?: string | null;
  target?: number;
}

const cuts = [5, 10, 20];

/** Asks at which price to send a message. */
function AlertSheet({ item, money, close }: { item: AlertFor; money: MoneyIn; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [target, setTarget] = useState(item.target?.toFixed(2) ?? '');
  const now = money.chosen === money.shown ? item.price : null;
  const save = useChange({
    parts: inventoryParts,
    send: () =>
      saveItemAlert({
        path: { guildId: server.id },
        body: { game: item.game, marketName: item.marketName, target },
        throwOnError: true,
      }),
    done: () => t('Inv_AlertSaved'),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Inv_AlertTitle')}>
      <Txt size="small" tone="muted">
        {t('Inv_AlertLead')}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <ItemPicture item={item} width={80} height={64} />
        <View style={{ flex: 1 }}>
          <Txt bold>{item.name}</Txt>
          <Txt size="small" tone="subtle">
            {[gameNames[item.game], now !== null && t('Inv_PriceNow', format.price(now, money.chosen))]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
        </View>
      </View>
      <Input
        label={t('Inv_Target', symbols[money.chosen])}
        value={target}
        onChangeText={setTarget}
        inputMode="decimal"
        maxLength={20}
        placeholder="12.50"
      />
      {now !== null && now > 0.05 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {cuts.map((cut) => (
            <Button
              key={cut}
              style={{ flex: 1, paddingHorizontal: 4 }}
              onPress={() => setTarget(((now * (100 - cut)) / 100).toFixed(2))}
            >
              {`−${cut}%`}
            </Button>
          ))}
        </View>
      )}
      <Button kind="primary" busy={save.isPending} disabled={!target.trim()} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}

function Alerts() {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.itemAlerts)}>{(data) => <AlertList data={data} />}</Loaded>;
}

function AlertList({ data }: { data: ItemAlerts }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const [editing, setEditing] = useState<AlertFor>();
  const path = { guildId: server.id };
  const remove = useChange<ItemAlert>({
    parts: inventoryParts,
    send: ({ id }) => removeItemAlert({ path: { ...path, id }, throwOnError: true }),
    show: (alert, set) =>
      set(queries.itemAlerts, (all) => ({ ...all, alerts: all.alerts.filter(({ id }) => id !== alert.id) })),
    done: ({ name }) => t('Inv_AlertRemoved', name),
    undo:
      ({ id }) =>
      () =>
        restoreItemAlert({ path: { ...path, id }, throwOnError: true }),
  });
  return (
    <>
      <Txt tone="muted">{t('Inv_AlertsLead')}</Txt>
      <Txt size="small" tone="subtle">
        {t('Mg_Limit', data.alerts.length, data.limit)}
      </Txt>
      {data.alerts.length === 0 && <Empty title={t('Inv_AlertsEmpty')} />}
      {data.alerts.map((alert) => (
        <Card key={alert.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12 }}>
          <ItemPicture item={alert} />
          <View style={{ flex: 1, gap: 2 }}>
            <Txt size="small" bold>
              {alert.name}
            </Txt>
            <Txt size="small" tone="muted">
              {`${t('Inv_TargetIs')} ${format.price(alert.target, alert.currency)}`}
            </Txt>
            <Txt size="small" tone="muted">
              {`${t('Inv_NowIs')} ${
                alert.price !== null
                  ? format.price(alert.price, alert.currency)
                  : t(alert.known ? 'Inv_NoListing' : 'Inv_NoPrice')
              }`}
            </Txt>
            {alert.toldAt && (
              <Txt size="caption" tone="subtle">
                {t('Inv_Told', format.ago(alert.toldAt))}
              </Txt>
            )}
            {alert.reached && <Badge tone="good">{t('Inv_Reached')}</Badge>}
          </View>
          <View>
            <IconButton
              icon="pencil"
              label={t('Inv_ChangeAlertFor', alert.name)}
              onPress={() => {
                // In another currency than now, the old numbers would mislead.
                const same = alert.currency === data.money.chosen;
                setEditing({ ...alert, price: same ? alert.price : null, target: same ? alert.target : undefined });
              }}
            />
            <IconButton icon="close" label={t('Inv_RemoveAlertFor', alert.name)} onPress={() => remove.mutate(alert)} />
          </View>
        </Card>
      ))}
      <Txt size="heading">{t('Inv_AddAlert')}</Txt>
      <Txt tone="muted">{data.alerts.length >= data.limit ? t('Inv_AlertsFull') : t('Inv_AddAlertLead')}</Txt>
      <Items market member={undefined} game={undefined} />
      <ByName onPick={setEditing} />
      {editing && (
        <AlertSheet key={editing.marketName} item={editing} money={data.money} close={() => setEditing(undefined)} />
      )}
    </>
  );
}

/** Members who share their value. */
function Board() {
  const t = useText();
  const { queries, session, format } = useServer();
  const share = useShare();
  return (
    <Loaded query={useQuery(queries.inventoryBoard)}>
      {({ people, shares, money }) => (
        <>
          {!shares && (
            <Card style={{ gap: 10 }}>
              <Txt tone="muted">{t('Inv_BoardJoin')}</Txt>
              <Button busy={share.isPending} onPress={() => share.mutate(true)}>
                {t('Inv_ShareMine')}
              </Button>
            </Card>
          )}
          {people.length === 0 && <Empty title={t('Inv_BoardEmpty')} />}
          {people.map(({ userId, total, cs2, dota2, week }, index) => (
            <Card key={userId} style={{ gap: 8, padding: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Txt bold tone={index === 0 ? 'warn' : 'subtle'} style={{ width: 24, textAlign: 'center' }}>
                  {index + 1}
                </Txt>
                <View style={{ flex: 1 }}>
                  <PersonRow
                    id={userId}
                    note={week === null ? undefined : t('Inv_WeekChange', format.money(week, money.shown, true))}
                  >
                    <Txt bold>{format.money(total, money.shown)}</Txt>
                  </PersonRow>
                </View>
              </View>
              <Bar value={total / Math.max(1, people[0]?.total ?? 1)} good={userId === session.userId} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Txt size="caption" tone="subtle" style={{ flex: 1 }}>
                  {`CS2 ${format.money(cs2, money.shown)} · Dota 2 ${format.money(dota2, money.shown)}`}
                </Txt>
                {userId !== session.userId && (
                  <Button
                    kind="quiet"
                    icon="backpack"
                    onPress={() => router.push({ pathname: '/inventory', params: { member: userId } })}
                  >
                    {t('Inv_Title')}
                  </Button>
                )}
              </View>
            </Card>
          ))}
        </>
      )}
    </Loaded>
  );
}
