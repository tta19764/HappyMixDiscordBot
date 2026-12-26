import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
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
  type View as Shown,
  shownAtOnce,
  times,
  viewerZone,
  views,
  week,
} from '@/anime/season';
import type { AnimeCard, AnimeSeasonPage } from '@/api/generated';
import { AnimeSheet, SlotRow, TitleCard } from '../../src/anime/parts';
import { createFormat, type Format, noon } from '../../src/format';
import { Select } from '../../src/pickers';
import { useServer, useText } from '../../src/server';
import { useSettings } from '../../src/session';
import { storage } from '../../src/storage';
import { BackButton, Button, Card, Empty, Input, Loaded, Rows, Screen, Segments, Toggle, Txt } from '../../src/ui';

const tabs = ['now', 'week', 'next', 'announced'] as const;
type Tab = (typeof tabs)[number];

/** Anime by seasons: what airs now, the week by day, what starts next, and all that is announced. Times are the viewer's own, not the server's. */
export default function Anime() {
  const t = useText();
  const { server, queries } = useServer();
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(tabs.find((item) => item === asked) ?? 'now');
  const [chosen, setChosen] = useState<AnimeCard>();
  const format = useMemo(() => createFormat(t, viewerZone(server.timeZone)), [t, server.timeZone]);
  const now = useQuery({ ...queries.animeNow, enabled: tab === 'now' || tab === 'week' });
  const next = useQuery({ ...queries.animeNext, enabled: tab === 'next' });
  const announced = useQuery({ ...queries.animeAnnounced, enabled: tab === 'announced' });
  const query = { now, week: now, next, announced }[tab];
  const { language } = useSettings();
  const lists = useLists();
  const [foreign, showForeign] = useForeign();
  const seen = <Page extends { titles: AnimeCard[] }>(page: Page): Page => ({
    ...page,
    titles: forViewer(page.titles, { language, foreign, lists }),
  });
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Anime_Title')}</Txt>
      <Txt size="small" tone="muted">
        {t('Anime_Lead')}
      </Txt>
      <Segments
        value={tab}
        onChange={setTab}
        options={[
          { value: 'now', label: t('Anime_Now') },
          { value: 'week', label: t('Anime_Week') },
          { value: 'next', label: t('Anime_Next') },
          { value: 'announced', label: t('Anime_Announced') },
        ]}
      />
      <Toggle label={t('Anime_Foreign')} value={foreign} onChange={showForeign} />
      {tab === 'announced' ? (
        <Kept key={tab} query={announced} format={format}>
          {(page, at) => (
            <Coming titles={seen(page).titles} hint={t('Anime_AnnouncedHint', at)} format={format} onOpen={setChosen} />
          )}
        </Kept>
      ) : tab === 'next' ? (
        <Kept key={tab} query={next} format={format}>
          {(page) => <Coming titles={seen(page).titles} season={page} format={format} onOpen={setChosen} />}
        </Kept>
      ) : (
        <Kept key={tab} query={now} format={format}>
          {(page) =>
            tab === 'week' ? (
              <Timetable page={seen(page)} format={format} onOpen={setChosen} />
            ) : (
              <ThisSeason page={seen(page)} format={format} onOpen={setChosen} />
            )
          }
        </Kept>
      )}
      {chosen && <AnimeSheet title={chosen} format={format} close={() => setChosen(undefined)} />}
    </Screen>
  );
}

/** Whether this phone shows Chinese and Korean titles too. */
function useForeign() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void storage.get('anime-foreign').then((kept) => setOn(kept === 'on'));
  }, []);
  const change = (next: boolean) => {
    setOn(next);
    void storage.set('anime-foreign', next ? 'on' : 'off');
  };
  return [on, change] as const;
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
    <Loaded query={query}>
      {(page) =>
        page.askedAt === null ? (
          <>
            <Empty title={t('Anime_Failed')} body={t('Anime_FailedBody')} />
            <Button icon="refresh" busy={query.isFetching} onPress={() => void query.refetch()}>
              {t('Error_Retry')}
            </Button>
          </>
        ) : (
          <>
            {page.failed && (
              <Card>
                <Txt size="small" tone="warn">
                  {t('Anime_Old', format.moment(page.askedAt))}
                </Txt>
              </Card>
            )}
            {children(page, format.moment(page.askedAt))}
          </>
        )
      }
    </Loaded>
  );
}

interface PartProps {
  page: AnimeSeasonPage;
  format: Format;
  onOpen: (title: AnimeCard) => void;
}

const useLists = () => useQuery(useServer().queries.animeWatchlists).data ?? [];

function Filters({
  choice,
  change,
  shows,
  children,
}: {
  choice: Choice;
  change: (choice: Choice) => void;
  shows: readonly Shown[];
  children?: ReactNode;
}) {
  const t = useText();
  return (
    <>
      <Segments
        value={choice.view}
        onChange={(view) => change({ ...choice, view })}
        options={shows.map((value) => ({ value, label: t(`Anime_View_${value}`) }))}
      />
      <Input label={t('Anime_Find')} value={choice.text} onChangeText={(text) => change({ ...choice, text })} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Select
          label={t('Anime_Kind')}
          value={choice.format}
          onChange={(format) => change({ ...choice, format })}
          options={(['all', ...formats] as const).map((value) => ({ value, label: t(`Anime_Kind_${value}`) }))}
        />
        {children}
      </View>
    </>
  );
}

function ThisSeason({ page, format, onOpen }: PartProps) {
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
        <Select
          label={t('Anime_Order')}
          value={order}
          onChange={setOrder}
          options={orders.map((value) => ({ value, label: t(`Anime_Order_${value}`) }))}
        />
      </Filters>
      <Txt size="heading">{`${t(`Anime_${page.season}`, String(page.year))} · ${shown.length}`}</Txt>
      {shown.length === 0 && <Empty title={t('Anime_None')} body={t('Anime_NoneBody')} />}
      {shown.slice(0, most).map((title) => (
        <TitleCard key={title.id} title={title} format={format} lists={lists} onOpen={onOpen} />
      ))}
      {shown.length > most && (
        <Button onPress={() => setMost(most + shownAtOnce)}>{t('Anime_More', shown.length - most)}</Button>
      )}
    </>
  );
}

function Timetable({ page, format, onOpen }: PartProps) {
  const t = useText();
  const { server } = useServer();
  const lists = useLists();
  const [mine, setMine] = useState<'all' | 'mine'>('all');
  const [picked, setPicked] = useState<string>();
  const titles = mine === 'mine' ? page.titles.filter((title) => lists.some((list) => isOn(list, title))) : page.titles;
  const days = week({ ...page, titles }, format.dateOf);
  // Yesterday's choice is gone after midnight.
  const shown = days.find(({ day }) => day === picked) ?? days[0];
  return (
    <>
      <Segments
        value={mine}
        onChange={setMine}
        options={(['all', 'mine'] as const).map((value) => ({ value, label: t(`Anime_View_${value}`) }))}
      />
      <Segments
        value={shown?.day}
        onChange={setPicked}
        options={days.map(({ day, slots }, index) => ({
          value: day,
          label: `${index === 0 ? t('Today') : `${format.shortWeekday(day)} ${Number(day.slice(8))}`} · ${slots.length}`,
        }))}
      />
      {shown && <Txt size="heading">{format.fullDay(noon(shown.day))}</Txt>}
      {shown?.slots.length ? (
        <Rows>
          {shown.slots.map((slot) => (
            <SlotRow key={`${slot.title.id}-${slot.episode.number}`} slot={slot} format={format} onOpen={onOpen} />
          ))}
        </Rows>
      ) : (
        <Txt tone="muted">{t('Anime_NoEpisodes')}</Txt>
      )}
      <Txt size="small" tone="subtle">
        {t('Anime_Zone', viewerZone(server.timeZone).replaceAll('_', ' '))}
      </Txt>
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
  onOpen: PartProps['onOpen'];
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
    <V,>(set: (value: V) => void) =>
    (value: V) => {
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
          : `${format.month(`${key}-15`)} ${key.slice(0, 4)}`;
  return (
    <>
      <Filters choice={choice} change={again(setChoice)} shows={['all', 'mine']}>
        {!season && (
          <Select
            label={t('Anime_When')}
            value={time}
            onChange={again(setTime)}
            options={['all', ...times(titles, format.dateOf)].map((value) => ({
              value,
              label: value === 'all' ? t('Anime_When_all') : value === 'unknown' ? t('Anime_NoDate') : value,
            }))}
          />
        )}
        {!season && (
          <Select
            label={t('Anime_Order')}
            value={order}
            onChange={again(setOrder)}
            options={comingOrders.map((value) => ({ value, label: t(`Anime_Order_${value}`) }))}
          />
        )}
      </Filters>
      <Txt size="heading">
        {`${season ? t(`Anime_${season.season}`, String(season.year)) : t('Anime_Announced')} · ${count}`}
      </Txt>
      {hint && (
        <Txt size="small" tone="muted">
          {hint}
        </Txt>
      )}
      {count === 0 && <Empty title={t('Anime_None')} body={t('Anime_NoneBody')} />}
      {firstOf(groups, most).map((group) => (
        <View key={group.key} style={{ gap: 10 }}>
          {!!group.key && <Txt size="heading">{`${name(group.key)} · ${group.count}`}</Txt>}
          {group.items.map(({ title, premiere }) => (
            <TitleCard key={title.id} title={title} premiere={premiere} format={format} lists={lists} onOpen={onOpen} />
          ))}
        </View>
      ))}
      {count > most && <Button onPress={() => setMost(most + shownAtOnce)}>{t('Anime_More', count - most)}</Button>}
    </>
  );
}
