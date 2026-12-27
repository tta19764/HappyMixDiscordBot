import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  addMyGame,
  countMyPlay,
  type GamePreference,
  importMyGames,
  type MyGame,
  type MyGameList,
  type MyPlay,
  markMyGame,
  type PlaySharing,
  removeMyGame,
  restoreMyGame,
  saveMyPlay,
} from '@/api/generated';
import { readSeason } from '@/features/seasons';
import { marks, pick, places, type Sort, sorts } from '@/games/list';
import { gameEntry } from '@/groups/steam';
import { useChange } from '../../src/changes';
import { noon } from '../../src/format';
import { MyStats } from '../../src/games/MyStats';
import { Choice, Select } from '../../src/pickers';
import { GamePicture } from '../../src/pictures';
import { useServer, useText } from '../../src/server';
import {
  BackButton,
  Badge,
  Bar,
  Button,
  Card,
  Confirm,
  Empty,
  IconButton,
  Input,
  Loaded,
  Picture,
  Screen,
  Section,
  Segments,
  Sheet,
  Toggle,
  Txt,
} from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

const markNames = { want: 'Grp_Want', can: 'Grp_Can', wont: 'Grp_Wont' } as const;
/** What shows someone's games elsewhere. */
const parts = [['my-games'], ['members'], ['groups'], ['profiles'], ['home']];
const playParts = [...parts, ['leaderboard'], ['cards']];

/** One's own games: the list with marks, and what one plays, and one's stats. */
export default function MyGames() {
  const t = useText();
  const { queries } = useServer();
  const { tab: asked, season: from } = useLocalSearchParams<{ tab?: string; season?: string }>();
  const [tab, setTab] = useState<'list' | 'play' | 'stats'>(asked === 'play' || asked === 'stats' ? asked : 'list');
  const [season, setSeason] = useState(readSeason(from));
  const games = useQuery(queries.myGames);
  const play = useQuery({ ...queries.myPlay, enabled: tab === 'play' });
  const stats = useQuery({ ...queries.myStats(season), enabled: tab === 'stats' });
  return (
    <Screen onRefresh={{ play, stats, list: games }[tab].refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Games_Title')}</Txt>
      <Segments
        value={tab}
        onChange={setTab}
        options={[
          { value: 'list', label: t('Mg_List') },
          { value: 'play', label: t('Mg_Play') },
          { value: 'stats', label: t('Mg_Stats') },
        ]}
      />
      {tab === 'stats' ? (
        <MyStats season={season} onSeason={setSeason} />
      ) : tab === 'play' ? (
        <Loaded query={play}>
          {(data) => (
            <>
              {data.now && <Now now={data.now} />}
              <Time play={data} />
              <Sharing play={data} />
            </>
          )}
        </Loaded>
      ) : (
        <Loaded query={games}>{(list) => <List list={list} />}</Loaded>
      )}
      <Button icon="links" onPress={() => router.push('/accounts')}>
        {t('Mg_Accounts')}
      </Button>
    </Screen>
  );
}

const atOnce = 30;

function List({ list }: { list: MyGameList }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const [mark, setMark] = useState<GamePreference | 'all'>('all');
  const [sort, setSort] = useState<Sort>('mark');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(atOnce);
  const [placed, setPlaced] = useState(() => places(list.games));
  const [adding, setAdding] = useState(false);
  const reorder = () => {
    setPlaced(places(list.games));
    setShown(atOnce);
  };
  const path = { guildId: server.id };
  const change = useChange<{ game: MyGame; preference: GamePreference }>({
    parts,
    send: ({ game, preference }) => markMyGame({ path, body: { key: game.key, preference }, throwOnError: true }),
    show: ({ game, preference }, set) =>
      set(queries.myGames, (all) => ({
        ...all,
        games: all.games.map((item) => (item.key === game.key ? { ...item, preference } : item)),
      })),
  });
  const remove = useChange<MyGame>({
    parts,
    send: ({ key }) => removeMyGame({ path, body: { key }, throwOnError: true }),
    show: (game, set) =>
      set(queries.myGames, (all) => ({ ...all, games: all.games.filter((item) => item.key !== game.key) })),
    done: ({ name }) => t('Mg_Removed', name),
    undo:
      ({ key }) =>
      () =>
        restoreMyGame({ path, body: { key }, throwOnError: true }),
  });
  const read = useChange<void, { data: { added: number; updated: number } }>({
    parts,
    send: () => importMyGames({ path, throwOnError: true }),
    done: (_, { data }) => t('Mg_Imported', data.added, data.updated),
  });
  const found = pick(list.games, mark, text, sort, placed);
  const count = (value: GamePreference | 'all') =>
    value === 'all' ? list.games.length : list.games.filter((game) => game.preference === value).length;
  return (
    <>
      {!list.steamLinked && <Empty title={t('Mg_LinkTitle')} body={t('Mg_LinkBody')} />}
      <Button kind="primary" icon="plus" onPress={() => setAdding(true)}>
        {t('Mg_AddTitle')}
      </Button>
      {list.steamLinked && list.canImport && (
        <Button icon="refresh" busy={read.isPending} onPress={() => read.mutate()}>
          {t(read.isPending ? 'Mg_Importing' : 'Mg_Import')}
        </Button>
      )}
      {list.importedAt && (
        <Txt size="small" tone="subtle">
          {t('Mg_ImportedAt', format.ago(list.importedAt))}
        </Txt>
      )}
      {list.games.length === 0 ? (
        <Empty title={t('Mg_EmptyTitle')} body={t('Mg_EmptyBody')} />
      ) : (
        <>
          <Segments
            value={mark}
            onChange={(next) => {
              setMark(next);
              reorder();
            }}
            options={(['all', ...marks] as const).map((value) => ({
              value,
              label: `${t(value === 'all' ? 'Mg_All' : markNames[value])} ${format.number(count(value))}`,
            }))}
          />
          <Input
            label={t('Ppl_FindGame')}
            value={text}
            onChangeText={(next) => {
              setText(next);
              reorder();
            }}
          />
          <View style={{ flexDirection: 'row' }}>
            <Select
              label={t('Mg_Sort')}
              value={sort}
              onChange={(next) => {
                setSort(next);
                reorder();
              }}
              options={sorts.map((value) => ({ value, label: t(`Mg_Sort_${value}`) }))}
            />
          </View>
          {found.length === 0 && <Empty title={t('Mg_NoneFound')} />}
          {found.slice(0, shown).map((game) => (
            <GameCard
              key={game.key}
              game={game}
              onMark={(preference) => change.mutate({ game, preference })}
              onRemove={() => remove.mutate(game)}
            />
          ))}
          {found.length > shown && (
            <Button onPress={() => setShown(shown + atOnce)}>
              {`${t('Mg_More')} (${format.number(found.length - shown)})`}
            </Button>
          )}
        </>
      )}
      {adding && <AddGame close={() => setAdding(false)} />}
    </>
  );
}

function GameCard({
  game,
  onMark,
  onRemove,
}: {
  game: MyGame;
  onMark: (preference: GamePreference) => void;
  onRemove: () => void;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card style={{ gap: 10, padding: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <GamePicture url={game.imageUrl} appId={game.appId} width={96} faded={game.preference === 'wont'} />
        <View style={{ flex: 1 }}>
          <Txt bold>{game.name}</Txt>
          <Txt size="small" tone="subtle">
            {game.playedMinutes
              ? t('Mg_Played', format.played(game.playedMinutes))
              : t(game.fromSteam ? 'Mg_NotPlayed' : 'Mg_ByHand')}
          </Txt>
          {!!game.recentMinutes && (
            <Txt size="small" tone="mint">
              {t('Mg_Recent', format.played(game.recentMinutes))}
            </Txt>
          )}
        </View>
        <IconButton icon="close" label={t('Mg_Remove', game.name)} onPress={onRemove} />
      </View>
      <Marks value={game.preference} onChange={onMark} />
    </Card>
  );
}

/** Three answers over the whole width. */
function Marks({ value, onChange }: { value: GamePreference; onChange: (value: GamePreference) => void }) {
  const t = useText();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {marks.map((mark) => (
        <Button
          key={mark}
          selected={value === mark}
          style={{ flex: 1, paddingHorizontal: 4 }}
          onPress={() => value !== mark && onChange(mark)}
        >
          {t(markNames[mark])}
        </Button>
      ))}
    </View>
  );
}

function AddGame({ close }: { close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const [text, setText] = useState('');
  const [mark, setMark] = useState<GamePreference>('want');
  const search = useDebounced(text.trim());
  const entry = gameEntry(search);
  const { data: found } = useQuery({
    ...queries.media('game', search),
    enabled: search.length > 1 && !entry.steam,
  });
  const add = useChange<{ name: string; steam?: string | null; source?: string; externalId?: string }>({
    parts,
    send: (game) =>
      addMyGame({ path: { guildId: server.id }, body: { ...game, preference: mark }, throwOnError: true }),
    done: ({ name }) => t('Mg_Added', name),
    after: () => setText(''),
  });
  return (
    <Sheet open close={close} title={t('Mg_AddTitle')}>
      <Txt size="small" tone="muted">
        {t('Mg_AddLead')}
      </Txt>
      <Txt size="small" bold>
        {t('Mg_AddMark')}
      </Txt>
      <Marks value={mark} onChange={setMark} />
      <Input label={t('Grp_FindGame')} value={text} onChangeText={setText} />
      {search.length > 1 &&
        found?.map((game) => (
          <Choice
            key={`${game.source}-${game.externalId}`}
            label={[game.title, game.year].filter(Boolean).join(' ')}
            selected={false}
            disabled={add.isPending}
            before={<Picture id={game.title} name={game.title} url={game.imageUrl} size={40} square />}
            onPress={() =>
              add.mutate({
                name: game.title,
                source: game.source ?? undefined,
                externalId: game.externalId ?? undefined,
              })
            }
          />
        ))}
      {search !== '' && (
        <Button icon="plus" busy={add.isPending} onPress={() => add.mutate(entry)}>
          {t('Grp_AddAs', entry.name)}
        </Button>
      )}
    </Sheet>
  );
}

const Sources = ({ onSteam, onDiscord }: { onSteam: boolean; onDiscord: boolean }) => (
  <View style={{ flexDirection: 'row', gap: 6 }}>
    {onSteam && <Badge>Steam</Badge>}
    {onDiscord && <Badge>Discord</Badge>}
  </View>
);

function Now({ now }: { now: NonNullable<MyPlay['now']> }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <GamePicture url={now.imageUrl} width={110} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt size="small" tone="mint" bold>
          {t('Mg_NowPlaying')}
        </Txt>
        <Txt bold>{now.name}</Txt>
        <Txt size="small" tone="subtle">
          {t('Mg_Since', format.duration(now.since))}
        </Txt>
        <Sources {...now} />
      </View>
    </Card>
  );
}

function Time({ play }: { play: MyPlay }) {
  const t = useText();
  const { server, format } = useServer();
  const [period, setPeriod] = useState<'week' | 'allTime'>(play.week.length > 0 ? 'week' : 'allTime');
  const [asking, setAsking] = useState<string>();
  const list = play[period];
  const longest = Math.max(1, ...list.map((game) => game.seconds));
  const stop = useChange<string>({
    parts: playParts,
    send: (game) => countMyPlay({ path: { guildId: server.id }, body: { game, counts: false }, throwOnError: true }),
    done: (game) => t('Mg_DontCountDone', game),
    after: () => setAsking(undefined),
  });
  return (
    <Section title={t('Mg_PlayTime')}>
      <Segments
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week', label: t('Mg_Week') },
          { value: 'allTime', label: t('Mg_AllTime') },
        ]}
      />
      {list.length === 0 && (
        <View>
          <Txt bold>{t('Mg_NoPlayTitle')}</Txt>
          <Txt tone="muted">{t(play.sharing.shares ? 'Mg_NoPlayBody' : 'Mg_PlayOffBody')}</Txt>
        </View>
      )}
      {list.map((game) => {
        const day = format.day(noon(game.lastDay));
        return (
          <View key={game.name} style={{ gap: 8, paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <GamePicture url={game.imageUrl} width={80} />
              <View style={{ flex: 1 }}>
                <Txt bold>{game.name}</Txt>
                <Txt size="small" tone="subtle">
                  {t('Mg_LastPlayed', day.charAt(0).toLocaleLowerCase() + day.slice(1))}
                </Txt>
              </View>
              <Txt bold>{format.played(game.seconds / 60)}</Txt>
            </View>
            <Bar value={game.seconds / longest} good />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Sources {...game} />
              <Button kind="quiet" onPress={() => setAsking(game.name)}>
                {t('Mg_DontCount')}
              </Button>
            </View>
          </View>
        );
      })}
      <Confirm
        open={asking !== undefined}
        close={() => setAsking(undefined)}
        title={t('Mg_DontCountTitle', asking ?? '')}
        body={t('Mg_DontCountBody')}
        action={t('Mg_DontCountDo')}
        busy={stop.isPending}
        onConfirm={() => asking && stop.mutate(asking)}
      />
    </Section>
  );
}

function Sharing({ play }: { play: MyPlay }) {
  const t = useText();
  const { server, queries } = useServer();
  const { sharing } = play;
  const path = { guildId: server.id };
  const save = useChange<PlaySharing>({
    parts: playParts,
    send: (body) => saveMyPlay({ path, body, throwOnError: true }),
    show: (next, set) => set(queries.myPlay, (page) => ({ ...page, sharing: next })),
  });
  const again = useChange<string>({
    parts: playParts,
    send: (game) => countMyPlay({ path, body: { game, counts: true }, throwOnError: true }),
    show: (game, set) =>
      set(queries.myPlay, (page) => ({ ...page, notCounted: page.notCounted.filter((name) => name !== game) })),
  });
  return (
    <>
      <Section title={t('Mg_WhatShows')}>
        <Toggle
          label={t('Mg_ShowPlay')}
          hint={t('Mg_ShowPlayHint')}
          value={sharing.shares}
          disabled={save.isPending}
          onChange={(shares) => save.mutate({ ...sharing, shares })}
        />
        <Toggle
          label={t('Mg_UseSteam')}
          hint={t(play.steamVerified ? 'Mg_UseSteamHint' : 'Mg_UseSteamNone')}
          value={sharing.usesSteam}
          disabled={!sharing.shares || save.isPending}
          onChange={(usesSteam) => save.mutate({ ...sharing, usesSteam })}
        />
        <Toggle
          label={t('Mg_UseDiscord')}
          hint={t(play.readsStatuses ? 'Mg_UseDiscordHint' : 'Mg_UseDiscordOff')}
          value={sharing.usesDiscord}
          disabled={!sharing.shares || save.isPending}
          onChange={(usesDiscord) => save.mutate({ ...sharing, usesDiscord })}
        />
      </Section>
      {play.notCounted.length > 0 && (
        <Section title={t('Mg_NotCounted')}>
          {play.notCounted.map((game) => (
            <View key={game} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Txt style={{ flex: 1 }}>{game}</Txt>
              <Button onPress={() => again.mutate(game)}>{t('Mg_CountAgain')}</Button>
            </View>
          ))}
        </Section>
      )}
    </>
  );
}
