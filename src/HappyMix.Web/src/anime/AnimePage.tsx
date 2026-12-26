import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Note, PageHead, Tabs } from '@/admin/parts';
import type { AnimeCard, AnimeSeasonPage } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { type Format, noon, useFormatIn } from '@/lib/format';
import { keptSwitch } from '@/lib/keptSwitch';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Check, DayStrip, Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { AnimeSheet } from './AnimeSheet';
import { SlotButton, TitleCard } from './parts';
import {
  type Choice,
  type ComingOrder,
  choose,
  coming,
  comingOrders,
  firstOf,
  formats,
  forViewer,
  inOrder,
  isOn,
  type Order,
  orders,
  shownAtOnce,
  times,
  type View,
  viewerZone,
  views,
  week,
} from './season';

/** Whether this browser shows Chinese and Korean titles too. */
const foreignShown = keptSwitch('hm-anime-foreign', false);

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Anime_Now'],
  ['week', 'Anime_Week'],
  ['next', 'Anime_Next'],
  ['announced', 'Anime_Announced'],
];
const grid = 'grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(21rem,1fr))]';

/** Anime by seasons: what airs now, the week by day, what starts next, and all that is announced. Times are the viewer's own, not the server's. */
export function AnimePage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const { server, queries } = useServer();
  const format = useFormatIn(viewerZone(server.timeZone));
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  const now = useQuery({ ...queries.animeNow, enabled: open === undefined || open === 'week' });
  const next = useQuery({ ...queries.animeNext, enabled: open === 'next' });
  const [chosen, setChosen] = useState<AnimeCard>();
  const announced = useQuery({ ...queries.animeAnnounced, enabled: open === 'announced' });
  const lists = useLists();
  const foreign = foreignShown.useIsOn();
  const seen = <Page extends { titles: AnimeCard[] }>(page: Page): Page => ({
    ...page,
    titles: forViewer(page.titles, { language: t.language, foreign, lists }),
  });
  return (
    <>
      <PageHead title={t('Anime_Title')} lead={t('Anime_Lead')} />
      <Tabs
        label={t('Anime_Title')}
        page="anime"
        open={open}
        items={tabs.map(([key, label]) => ({ key, label: t(label) }))}
      />
      <Check
        label={t('Anime_Foreign')}
        checked={foreign}
        onChange={(event) => foreignShown.turn(event.target.checked)}
      />
      {open === 'announced' ? (
        <Kept key={open} query={announced} format={format}>
          {(page, at) => (
            <Coming titles={seen(page).titles} hint={t('Anime_AnnouncedHint', at)} format={format} onOpen={setChosen} />
          )}
        </Kept>
      ) : open === 'next' ? (
        <Kept key={open} query={next} format={format}>
          {(page) => <Coming titles={seen(page).titles} season={page} format={format} onOpen={setChosen} />}
        </Kept>
      ) : (
        <Kept key={open} query={now} format={format}>
          {(page) =>
            open === 'week' ? (
              <Timetable page={seen(page)} format={format} onOpen={setChosen} />
            ) : (
              <ThisSeason page={seen(page)} format={format} onOpen={setChosen} />
            )
          }
        </Kept>
      )}
      <AnimeSheet title={chosen} format={format} close={() => setChosen(undefined)} />
    </>
  );
}

/** What AniList said, a word when that is old because it doesn't answer, or a button to try again when it never did. */
function Kept<Page extends { askedAt: string | null; failed: boolean }>({
  query,
  format,
  children,
}: {
  query: UseQueryResult<Page>;
  format: Format;
  children: (page: Page, at: string) => ReactNode;
}) {
  const t = useText();
  return (
    <Loaded query={query} skeleton="h-120">
      {(page) =>
        page.askedAt === null ? (
          <Empty title={t('Anime_Failed')} body={t('Anime_FailedBody')}>
            <Button busy={query.isFetching} onClick={() => void query.refetch()}>
              <Icon name="refresh" />
              {t('Error_Retry')}
            </Button>
          </Empty>
        ) : (
          <div className="page-in space-y-5">
            {page.failed && <Note tone="warn">{t('Anime_Old', format.moment(page.askedAt))}</Note>}
            {children(page, format.moment(page.askedAt))}
          </div>
        )
      }
    </Loaded>
  );
}

interface ViewProps {
  page: AnimeSeasonPage;
  format: Format;
  onOpen: (title: AnimeCard) => void;
}

const useLists = () => useQuery(useServer().queries.animeWatchlists).data ?? [];

function Heading({ count, children }: { count: number; children: ReactNode }) {
  const { format } = useServer();
  return (
    <h2 className="flex items-baseline gap-2 text-heading font-semibold">
      {children}
      <span className="text-small font-normal text-text-subtle">{format.number(count)}</span>
    </h2>
  );
}

function Filters({
  choice,
  change,
  shows,
  children,
}: {
  choice: Choice;
  change: (choice: Choice) => void;
  shows: readonly View[];
  children?: ReactNode;
}) {
  const t = useText();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segments
        label={t('Anime_View')}
        value={choice.view}
        options={shows.map((value) => ({ value, label: t(`Anime_View_${value}`) }))}
        onChange={(view) => change({ ...choice, view })}
      />
      <input
        type="search"
        value={choice.text}
        onChange={(event) => change({ ...choice, text: event.target.value })}
        aria-label={t('Anime_Find')}
        placeholder={t('Anime_Find')}
        className={cn(inputClass, 'md:w-auto md:min-w-48 md:flex-1')}
      />
      <select
        value={choice.format}
        onChange={(event) => change({ ...choice, format: event.target.value as Choice['format'] })}
        aria-label={t('Anime_Kind')}
        className={cn(inputClass, 'w-auto max-md:flex-1')}
      >
        {(['all', ...formats] as const).map((value) => (
          <option key={value} value={value}>
            {t(`Anime_Kind_${value}`)}
          </option>
        ))}
      </select>
      {children}
    </div>
  );
}

const Nothing = () => {
  const t = useText();
  return <Empty title={t('Anime_None')} body={t('Anime_NoneBody')} />;
};

function ThisSeason({ page, format, onOpen }: ViewProps) {
  const t = useText();
  const lists = useLists();
  const [choice, setChoice] = useState<Choice>({ view: 'airing', format: 'all', text: '' });
  const [order, setOrder] = useState<Order>('popular');
  const [most, setMost] = useState(shownAtOnce);
  const shown = inOrder(choose(page.titles, choice, lists), order);
  return (
    <>
      <Filters
        choice={choice}
        shows={views}
        change={(next) => {
          setChoice(next);
          setMost(shownAtOnce);
        }}
      >
        <select
          value={order}
          onChange={(event) => setOrder(event.target.value as Order)}
          aria-label={t('Anime_Order')}
          className={cn(inputClass, 'w-auto max-md:flex-1')}
        >
          {orders.map((value) => (
            <option key={value} value={value}>
              {t(`Anime_Order_${value}`)}
            </option>
          ))}
        </select>
      </Filters>
      <Heading count={shown.length}>{t(`Anime_${page.season}`, String(page.year))}</Heading>
      {shown.length === 0 ? (
        <Nothing />
      ) : (
        <ul className={grid}>
          {shown.slice(0, most).map((title) => (
            <li key={title.id} className="flex min-w-0">
              <TitleCard title={title} format={format} lists={lists} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
      {shown.length > most && (
        <Button onClick={() => setMost(most + shownAtOnce)}>{t('Anime_More', shown.length - most)}</Button>
      )}
    </>
  );
}

function Timetable({ page, format, onOpen }: ViewProps) {
  const t = useText();
  const { server } = useServer();
  const lists = useLists();
  const [mine, setMine] = useState<'all' | 'mine'>('all');
  const [picked, setPicked] = useState<string>();
  const titles = mine === 'mine' ? page.titles.filter((title) => lists.some((list) => isOn(list, title))) : page.titles;
  const days = week({ ...page, titles }, format.dateOf);
  // Yesterday's choice is gone after midnight.
  const day = days.some((item) => item.day === picked) ? picked : days[0]?.day;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segments
          label={t('Anime_View')}
          value={mine}
          onChange={setMine}
          options={(['all', 'mine'] as const).map((value) => ({ value, label: t(`Anime_View_${value}`) }))}
        />
        <p className="min-w-0 flex-1 basis-64 text-small text-text-muted">
          {t('Anime_Zone', viewerZone(server.timeZone).replaceAll('_', ' '))}
        </p>
      </div>
      <div className="xl:hidden">
        <DayStrip from={days[0]?.day ?? ''} value={day} onChange={setPicked}>
          {(date) => (
            <span className="text-small text-text-muted">
              {format.number(days.find((item) => item.day === date)?.slots.length ?? 0)}
            </span>
          )}
        </DayStrip>
      </div>
      <div className="xl:grid xl:grid-cols-7 xl:gap-2">
        {days.map(({ day: date, slots }, index) => (
          <section
            key={date}
            aria-label={format.fullDay(noon(date))}
            className={cn('page-in min-w-0', date !== day && 'max-xl:hidden')}
          >
            <h2
              className={cn(
                'mb-3 font-semibold max-xl:text-heading xl:border-b-2 xl:border-border xl:pb-2',
                index === 0 && 'xl:border-brand',
              )}
            >
              <span className="xl:hidden">{format.fullDay(noon(date))}</span>
              <span className="max-xl:hidden">{index === 0 ? t('Today') : format.shortDate(noon(date))}</span>
            </h2>
            {slots.length === 0 ? (
              <p className="text-small text-text-subtle">{t('Anime_NoEpisodes')}</p>
            ) : (
              <ul className="grid gap-2 md:max-xl:grid-cols-2">
                {slots.map((slot) => (
                  <li key={`${slot.title.id}-${slot.episode.number}`} className="flex min-w-0">
                    <SlotButton slot={slot} format={format} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

/** What comes, by date: the next season, or all that is announced when there is no season. */
function Coming({
  titles,
  season,
  hint,
  format,
  onOpen,
}: {
  titles: AnimeCard[];
  season?: AnimeSeasonPage;
  hint?: string;
  format: Format;
  onOpen: ViewProps['onOpen'];
}) {
  const t = useText();
  const lists = useLists();
  const [choice, setChoice] = useState<Choice>({ view: 'all', format: 'all', text: '' });
  const [time, setTime] = useState('all');
  const [order, setOrder] = useState<ComingOrder>('date');
  const [most, setMost] = useState(shownAtOnce);
  const groups = coming(choose(titles, choice, lists), { time, order }, format.dateOf);
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  const again =
    <Value,>(set: (value: Value) => void) =>
    (value: Value) => {
      set(value);
      setMost(shownAtOnce);
    };
  const name = (key: string) =>
    key === 'started'
      ? t('Anime_Started')
      : key === 'unknown'
        ? t('Anime_NoDate')
        : key.length === 4
          ? t('Anime_NoMonth', key)
          : `${format.month(Number(key.slice(5)))} ${key.slice(0, 4)}`;
  return (
    <>
      <Filters choice={choice} change={again(setChoice)} shows={['all', 'mine']}>
        {!season && (
          <>
            <select
              value={time}
              onChange={(event) => again(setTime)(event.target.value)}
              aria-label={t('Anime_When')}
              className={cn(inputClass, 'w-auto max-md:flex-1')}
            >
              {['all', ...times(titles, format.dateOf)].map((value) => (
                <option key={value} value={value}>
                  {value === 'all' ? t('Anime_When_all') : value === 'unknown' ? t('Anime_NoDate') : value}
                </option>
              ))}
            </select>
            <select
              value={order}
              onChange={(event) => again(setOrder)(event.target.value as ComingOrder)}
              aria-label={t('Anime_Order')}
              className={cn(inputClass, 'w-auto max-md:flex-1')}
            >
              {comingOrders.map((value) => (
                <option key={value} value={value}>
                  {t(`Anime_Order_${value}`)}
                </option>
              ))}
            </select>
          </>
        )}
      </Filters>
      <div>
        <Heading count={count}>
          {season ? t(`Anime_${season.season}`, String(season.year)) : t('Anime_Announced')}
        </Heading>
        {hint && <p className="mt-1 text-small text-text-muted">{hint}</p>}
      </div>
      {count === 0 && <Nothing />}
      {firstOf(groups, most).map((group) => (
        <section key={group.key} aria-label={group.key ? name(group.key) : t('Anime_Announced')}>
          {group.key && (
            <h3 className="mb-3 flex items-center gap-2 font-semibold">
              {name(group.key)}
              <Badge>{format.number(group.count)}</Badge>
            </h3>
          )}
          <ul className={grid}>
            {group.items.map(({ title, premiere }) => (
              <li key={title.id} className="flex min-w-0">
                <TitleCard title={title} premiere={premiere} format={format} lists={lists} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {count > most && <Button onClick={() => setMost(most + shownAtOnce)}>{t('Anime_More', count - most)}</Button>}
    </>
  );
}
