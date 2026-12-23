import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import {
  type GroupPage as Group,
  type GroupStatsCard,
  type GroupStatsPage,
  type GroupStatsPages,
  type HomeYours,
  refreshMyStats,
  type StatCardState,
  type StatNumber,
  type StatsGame,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { RankPicture, RiotNotice, rankPictures } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { Bar, Button, Card, IconButton, LinkButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { MatchRow, Pick, useNumbers } from './MatchRow';
import { Block, useGroupChange } from './parts';
import { together } from './stats';

export const gameNames: Record<StatsGame, string> = {
  dota2: 'Dota 2',
  cs2: 'Counter-Strike 2',
  lol: 'League of Legends',
};
const rate = (won: number, games: number) => (games === 0 ? 0 : (won / games) * 100);

export function StatsTab({ group }: { group: Group }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.groupStats(group.id))} skeleton="h-120">
      {(stats) => <Stats group={group} stats={stats} />}
    </Loaded>
  );
}

function Stats({ group, stats }: { group: Group; stats: GroupStatsPages }) {
  const t = useText();
  const { server, session, format } = useServer();
  const [game, setGame] = useState(stats.games[0]?.game);
  const [days, setDays] = useState<'30' | '7'>('30');
  const refresh = useGroupChange({
    refresh: [['groups', group.id, 'stats']],
    send: () => refreshMyStats({ path: { guildId: server.id, groupId: group.id }, throwOnError: true }),
    done: 'Stat_DoneRefresh',
  });
  const page = stats.games.find((item) => item.game === game);
  if (!page) return <Empty title={t('Stat_NoGameTitle')} body={t('Stat_NoGameBody')} />;
  const since = Date.now() - Number(days) * 86_400_000;
  const matches = page.matches.filter((match) => Date.parse(match.startedAt) >= since);
  const mine = page.cards.find((card) => card.userId === session.userId);
  const needsLink = stats.isMember && !(page.game === 'lol' ? stats.riotLinked : stats.steamLinked);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {stats.games.length > 1 && (
          <Segments
            label={t('Area_Games')}
            value={page.game}
            onChange={setGame}
            options={stats.games.map((item) => ({ value: item.game, label: gameNames[item.game] }))}
          />
        )}
        <Segments
          label={t('Stat_Period')}
          value={days}
          onChange={setDays}
          options={(['30', '7'] as const).map((value) => ({ value, label: t.count('Stat_Days', Number(value)) }))}
        />
        {stats.isMember && (
          <span className="ml-auto flex items-center gap-3 text-small text-text-subtle">
            {mine?.updatedAt && t('Stat_Updated', format.ago(mine.updatedAt))}
            <IconButton label={t('Stat_Refresh')} disabled={refresh.isPending} onClick={() => refresh.mutate()}>
              <Icon name="refresh" className={cn(refresh.isPending && 'motion-safe:animate-spin')} />
            </IconButton>
          </span>
        )}
      </div>
      {needsLink ? (
        <Hint text={t(page.game === 'lol' ? 'Stat_LinkRiot' : 'Stat_LinkSteam')}>
          <LinkButton href={`/app/servers/${server.id}/my-games/accounts`}>{t('Games_Title')}</LinkButton>
        </Hint>
      ) : (
        stats.isMember && !stats.youShare && <Hint text={t('Stat_NotSharing')} />
      )}
      <Summary matches={matches} />
      <Players page={page} />
      <Lists matches={matches} />
      <Matches key={page.game} group={group} page={page} matches={matches} />
      {page.game === 'lol' && <RiotNotice />}
    </div>
  );
}

const Hint = ({ text, children }: { text: string; children?: ReactNode }) => (
  <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
    <p className="flex-1 basis-60 text-text-muted">{text}</p>
    {children}
  </Card>
);

function Summary({ matches }: { matches: GroupStatsPage['matches'] }) {
  const t = useText();
  const { format } = useServer();
  if (matches.length === 0) return null;
  const { won, lost, streak, seconds, members } = together(matches);
  const facts: [TextKey, string, string][] = [
    ['Stat_Together', format.number(matches.length), t('Stat_WonLost', won, lost)],
    ['Stat_WinRate', format.percent(rate(won, won + lost)), t('Stat_WonOf', won, won + lost)],
    ['Stat_BestStreak', format.number(streak), t('Stat_WinsInRow')],
    ['Stat_AverageGame', t('Minutes', Math.round(seconds / 60)), ''],
    ['Stat_Squad', format.number(members, 1), t('Stat_SquadHint')],
  ];
  return (
    <Card className="grid grid-cols-2 gap-px overflow-hidden bg-border md:grid-cols-5">
      {facts.map(([name, value, note], index) => (
        <div key={name} className={cn('bg-surface px-4 py-3.5', index === 4 && 'max-md:col-span-2')}>
          <p className="text-small text-text-muted">{t(name)}</p>
          <p className="mt-0.5 text-xl/7.5 font-semibold">{value}</p>
          <p className="text-caption text-text-subtle">{note}</p>
        </div>
      ))}
    </Card>
  );
}

export const states: Record<Exclude<StatCardState, 'ready' | 'notShared'>, TextKey> = {
  noAccount: 'Stat_NoAccount',
  private: 'Stat_Private',
  waiting: 'Stat_WaitingState',
  failed: 'Stat_Failed',
  turnedOff: 'Stat_TurnedOff',
};

export function Players({ page }: { page: GroupStatsPage }) {
  const t = useText();
  const { person, format } = useServer();
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const ready = page.cards.filter((card) => card.state === 'ready');
  // Someone's second account isn't worth a line when their other one has a card.
  const missing = Map.groupBy(
    page.cards.filter((card) => card.state !== 'ready' && !ready.some((shown) => shown.userId === card.userId)),
    (card) => card.state,
  );
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <h2 className="flex-1 text-heading font-semibold">{t('Stat_Players')}</h2>
        {ready.length > 0 && (
          <Segments
            label={t('Stat_Players')}
            value={view}
            onChange={setView}
            options={[
              { value: 'cards', label: t('Stat_Cards') },
              { value: 'table', label: t('Stat_Table') },
            ]}
          />
        )}
      </div>
      {ready.length === 0 ? (
        <Empty title={t('Stat_NobodyTitle')} body={t('Stat_NobodyBody')} />
      ) : view === 'table' ? (
        <PlayersTable game={page.game} cards={ready} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))]">
          {ready.map((card) => (
            <li key={`${card.userId}-${card.label}`} className="page-in flex min-w-0">
              <PlayerCard game={page.game} card={card} />
            </li>
          ))}
        </ul>
      )}
      {[...missing].map(([state, cards]) => {
        const names = format.list([...new Set(cards.map((card) => person(card.userId).name))]);
        return (
          <p key={state} className="text-small text-text-subtle">
            {state === 'notShared'
              ? t('Stat_DontShare', names)
              : `${t(states[state as keyof typeof states])}: ${names}`}
          </p>
        );
      })}
    </section>
  );
}

/** The rank as words and pictures, for any of the games. */
function useRank() {
  const t = useText();
  const { format } = useServer();
  return (game: StatsGame, { dota, cs2, lol }: GroupStatsCard) => {
    const name =
      game === 'dota2'
        ? dota?.medal
          ? `${t(`Dota_Medal_${dota.medal}` as TextKey)} ${dota.place ? `#${format.number(dota.place)}` : dota.medal < 8 ? dota.stars : ''}`
          : null
        : game === 'cs2'
          ? cs2?.level && t('Yours_FaceitLevel', cs2.level)
          : lol?.tier && [t(`Lol_${lol.tier}` as TextKey), lol.division].filter(Boolean).join(' ');
    const note =
      game === 'cs2'
        ? cs2?.elo && t('Yours_Elo', format.number(cs2.elo))
        : game === 'lol' && lol?.tier && t('Yours_Points', lol.points);
    // Higher is better, for sorting.
    const order =
      game === 'dota2'
        ? (dota?.medal ?? 0) * 10 + (dota?.stars ?? 0)
        : game === 'cs2'
          ? (cs2?.elo ?? 0)
          : tiers.indexOf(lol?.tier ?? '') * 1000 +
            'IV III II I'.split(' ').indexOf(lol?.division ?? '') * 100 +
            (lol?.points ?? 0);
    const pictures = rankPictures(game === 'dota2' ? 'dota' : game, { dota, cs2, lol } as HomeYours);
    return { name: name || t('Yours_Unranked'), note: note || null, order, pictures };
  };
}
const tiers = 'IRON BRONZE SILVER GOLD PLATINUM EMERALD DIAMOND MASTER GRANDMASTER CHALLENGER'.split(' ');

function Form({ value }: { value: string }) {
  const t = useText();
  if (!value) return null;
  const results = [...value].slice(0, 10);
  return (
    <span
      role="img"
      aria-label={t(
        'Stat_LastTen',
        results.filter((result) => result === 'W').length,
        results.filter((result) => result !== 'W').length,
      )}
      className="flex gap-0.75"
    >
      {results.toReversed().map((result, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: results have only their order.
          key={index}
          className={cn('h-3.5 w-1.5 rounded-[1px]', result === 'W' ? 'bg-mint-fill' : 'bg-c-coral opacity-60')}
        />
      ))}
    </span>
  );
}

export function PlayerCard({ game, card }: { game: StatsGame; card: GroupStatsCard }) {
  const t = useText();
  const { session, person, format } = useServer();
  const { name: nameOf, value } = useNumbers();
  const rank = useRank()(game, card);
  const { name, avatarUrl } = person(card.userId);
  const winRate = card.winRate ?? (card.wins === null ? null : rate(card.wins, card.games));
  const partner = (pair: { first: string; second: string }) =>
    person(pair.first === card.userId ? pair.second : pair.first).name.split(' ')[0];
  const extra = [
    card.rankedGames > 0 && t('Stat_RankedGames', card.rankedGames),
    card.partyGames > 0 && t('Stat_PartyGames', card.partyGames),
    card.aramGames > 0 && t('Stat_AramGames', card.aramGames),
  ].filter(Boolean);
  return (
    <Card className={cn('flex w-full flex-col gap-4 p-4', card.userId === session.userId && 'border-border-hover')}>
      <header className="flex items-center gap-3">
        <PersonButton id={card.userId} tabIndex={-1} aria-hidden="true" className="rounded-full">
          <Avatar id={card.userId} name={name} url={avatarUrl} className="size-10" />
        </PersonButton>
        <div className="min-w-0 flex-1">
          <h3 className="flex font-semibold">
            <PersonButton id={card.userId} className="hover:underline">
              <PersonName id={card.userId} />
            </PersonButton>
          </h3>
          <p className="truncate text-small text-text-subtle">
            {[card.label, card.role && roleName(card.role), rank.note].filter(Boolean).join(' · ')}
          </p>
        </div>
        <span className="flex items-center gap-2 text-right text-small font-semibold">
          {rank.name}
          {rank.pictures.length > 0 && <RankPicture pictures={rank.pictures} className="size-11" />}
        </span>
      </header>
      {winRate !== null && (
        <div>
          <div className="flex items-end gap-3">
            <b className="text-2xl/7.5 font-semibold">{format.percent(winRate)}</b>
            <span className="min-w-0 flex-1 text-small text-text-subtle">
              {card.wins === null
                ? t.count('Stat_Games', card.games)
                : t('Stat_WonLost', card.wins, card.games - card.wins)}
              {card.allTime && ` (${t('Stat_AllTime')})`}
            </span>
            <span className="space-y-1 text-caption">
              <Form value={card.form} />
              {Math.abs(card.streak) > 1 && (
                <span className={cn('block text-right', card.streak > 0 ? 'text-mint' : 'text-text-subtle')}>
                  {t(card.streak > 0 ? 'Stat_WinStreak' : 'Stat_LossStreak', Math.abs(card.streak))}
                </span>
              )}
            </span>
          </div>
          <div className="mt-2">
            <Bar value={winRate / 100} tone="good" />
          </div>
        </div>
      )}
      {card.numbers.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-2 border-y border-border py-3">
          {card.numbers.map((item) => (
            <div key={item.kind}>
              <dt className="truncate text-caption text-text-subtle">{nameOf(item.kind)}</dt>
              <dd className="font-semibold">{value(item.kind, item.value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.top.length > 0 && (
        <div>
          <h4 className="mb-2 text-small font-medium text-text-muted">
            {t(game === 'cs2' ? 'Stat_BestMaps' : game === 'lol' ? 'Stat_TopChampions' : 'Stat_TopHeroes')}
          </h4>
          <ul className="space-y-1.5">
            {card.top.map((pick) => (
              <li key={pick.name} className="flex items-center gap-2.5 text-small">
                <Pick name={pick.name} url={pick.imageUrl} />
                <span className="min-w-0 flex-1 truncate">{pick.name}</span>
                <span className="text-text-subtle">{t.count('Stat_Games', pick.games)}</span>
                {pick.winRate !== null && (
                  <b className="w-10 text-right font-semibold">{format.percent(pick.winRate)}</b>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <dl className="mt-auto space-y-1 text-small">
        {card.withGroupGames > 0 && (
          <Line name={t('Stat_WithGroup')}>
            {t('Stat_WonOf', card.withGroupWins, card.withGroupGames)},{' '}
            {format.percent(rate(card.withGroupWins, card.withGroupGames))}
          </Line>
        )}
        {card.bestWith.length > 0 && (
          <Line name={t('Stat_BestWith')}>
            {card.bestWith.map((pair) => `${partner(pair)} ${format.percent(rate(pair.wins, pair.games))}`).join(', ')}
          </Line>
        )}
        {extra.length > 0 && <p className="text-text-subtle">{extra.join(' · ')}</p>}
      </dl>
      {card.links.length > 0 && (
        <footer className="flex flex-wrap gap-x-4 border-t border-border pt-3 text-small">
          {card.links.map((link) => (
            <a
              key={link.name}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="text-text-muted underline-offset-3 hover:text-text hover:underline"
            >
              {link.name}
            </a>
          ))}
        </footer>
      )}
    </Card>
  );
}

const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex gap-3">
    <dt className="flex-1 text-text-subtle">{name}</dt>
    <dd className="text-right">{children}</dd>
  </div>
);

/** Services write roles as MIDDLE or safe_lane. */
const roleName = (role: string) => {
  const words = role.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function PlayersTable({ game, cards }: { game: StatsGame; cards: GroupStatsCard[] }) {
  const t = useText();
  const { person, format } = useServer();
  const rankOf = useRank();
  const { name, value } = useNumbers();
  const [sort, setSort] = useState<{ by: string; up: boolean }>({ by: 'rank', up: false });
  const numbers = [...new Set(cards.flatMap((card) => card.numbers.map((item) => item.kind)))];
  const numberOf = (card: GroupStatsCard, kind: StatNumber) =>
    card.numbers.find((item) => item.kind === kind)?.value ?? null;
  const columns: {
    key: string;
    label: string;
    order: (card: GroupStatsCard) => number;
    cell: (card: GroupStatsCard) => ReactNode;
  }[] = [
    {
      key: 'rank',
      label: t('Stat_Rank'),
      order: (card) => rankOf(game, card).order,
      cell: (card) => {
        const rank = rankOf(game, card);
        return (
          <span className="flex items-center gap-2">
            {rank.pictures.length > 0 && <RankPicture pictures={rank.pictures} className="size-7" />}
            {rank.name}
          </span>
        );
      },
    },
    {
      key: 'games',
      label: t('Stat_GamesColumn'),
      order: (card) => card.games,
      cell: (card) => format.number(card.games),
    },
    {
      key: 'winRate',
      label: t('Stat_WinRate'),
      order: (card) => card.winRate ?? 0,
      cell: (card) => (card.winRate === null ? '–' : format.percent(card.winRate)),
    },
    {
      key: 'form',
      label: t('Stat_LastGames'),
      order: (card) => card.streak,
      cell: (card) => <Form value={card.form} />,
    },
    ...numbers.map((kind) => ({
      key: kind,
      label: name(kind),
      order: (card: GroupStatsCard) => numberOf(card, kind) ?? 0,
      cell: (card: GroupStatsCard) => {
        const own = numberOf(card, kind);
        const best = Math.max(...cards.map((other) => numberOf(other, kind) ?? 0));
        if (own === null) return '–';
        return (
          <span className={cn(cards.length > 1 && own === best && 'font-semibold text-mint')}>{value(kind, own)}</span>
        );
      },
    })),
    {
      key: 'group',
      label: t('Stat_WithGroup'),
      order: (card) => rate(card.withGroupWins, card.withGroupGames),
      cell: (card) => (card.withGroupGames === 0 ? '–' : t('Stat_WonOf', card.withGroupWins, card.withGroupGames)),
    },
  ];
  const order = columns.find((column) => column.key === sort.by)?.order ?? (() => 0);
  const rows = cards.toSorted((a, b) => (sort.up ? 1 : -1) * (order(a) - order(b)));
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-text-subtle">
          <tr>
            <th className="px-4 py-3 font-medium">{t('Stat_Player')}</th>
            {columns.map((column) => {
              const active = sort.by === column.key;
              return (
                <th
                  key={column.key}
                  aria-sort={active ? (sort.up ? 'ascending' : 'descending') : undefined}
                  className="px-1 font-medium whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => setSort({ by: column.key, up: active && !sort.up })}
                    className={cn(
                      'inline-flex min-h-9 items-center gap-1 rounded-control px-2 hover:bg-hover hover:text-text',
                      active && 'text-text',
                    )}
                  >
                    {column.label}
                    <Icon
                      name={active && sort.up ? 'up' : 'chevron'}
                      className={cn('size-3.5', !active && 'opacity-0')}
                    />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((card) => (
            <tr key={`${card.userId}-${card.label}`} className="border-t border-border">
              <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                {person(card.userId).name}
                {card.label && <span className="ml-2 font-normal text-text-subtle">{card.label}</span>}
              </td>
              {columns.map((column) => (
                <td key={column.key} className="px-3 whitespace-nowrap">
                  {column.cell(card)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function Lists({ matches }: { matches: GroupStatsPage['matches'] }) {
  const t = useText();
  const { person, format } = useServer();
  const { picks, pairs } = together(matches);
  if (picks.length === 0 && pairs.length === 0) return null;
  const maps = matches.some((match) => match.map);
  const first = (id: string) => person(id).name.split(' ')[0] ?? '';
  const row = 'flex items-center gap-3 py-2 text-small';
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {picks.length > 0 && (
        <Block title={t(maps ? 'Stat_Maps' : 'Stat_Picks')}>
          <ul className="divide-y divide-border">
            {picks.slice(0, 8).map((pick) => (
              <li key={pick.name} className={row}>
                <Pick name={pick.name} url={pick.imageUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{pick.name}</span>
                  {pick.mostBy && (
                    <span className="block text-text-subtle">{t('Stat_MostBy', first(pick.mostBy))}</span>
                  )}
                </span>
                <Rate games={pick.games} value={pick.winRate ?? 0} />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {pairs.length > 0 && (
        <Block title={t('Stat_Pairs')}>
          <ul className="divide-y divide-border">
            {pairs.slice(0, 8).map((pair) => (
              <li key={`${pair.first}-${pair.second}`} className={row}>
                <span className="min-w-0 flex-1 font-medium">
                  {format.list([first(pair.first), first(pair.second)])}
                </span>
                <Rate games={pair.games} value={rate(pair.wins, pair.games)} />
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}

function Rate({ games, value }: { games: number; value: number }) {
  const t = useText();
  const { format } = useServer();
  return (
    <>
      <span className="text-text-subtle">{t.count('Stat_Games', games)}</span>
      <span className="w-16 max-md:hidden">
        <Bar value={value / 100} tone="good" />
      </span>
      <b className="w-10 text-right font-semibold">{format.percent(value)}</b>
    </>
  );
}

function Matches({ group, page, matches }: { group: Group; page: GroupStatsPage; matches: GroupStatsPage['matches'] }) {
  const t = useText();
  const { session } = useServer();
  const [who, setWho] = useState('');
  const [shown, setShown] = useState(8);
  const filtered = matches.filter((match) => {
    const members = match.players.filter((player) => player.userId);
    if (who === 'full') return new Set(members.map((player) => player.userId)).size >= 5;
    return !who || members.some((player) => player.userId === session.userId);
  });
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <h2 className="flex-1 text-heading font-semibold">{t('Stat_Together')}</h2>
        {matches.length > 0 && (
          <select
            aria-label={t('Stat_WhoPlayed')}
            value={who}
            onChange={(event) => setWho(event.target.value)}
            className={cn(inputClass, 'w-auto')}
          >
            <option value="">{t('Stat_AnyMembers')}</option>
            <option value="me">{t('Stat_WithMe')}</option>
            <option value="full">{t('Stat_FullTeam')}</option>
          </select>
        )}
      </div>
      {filtered.length === 0 ? (
        <p className="px-4 pb-4 text-text-muted">{t('Stat_NoMatches')}</p>
      ) : (
        <div className="border-t border-border">
          {filtered.slice(0, shown).map((match) => (
            <MatchRow key={match.id} groupId={group.id} match={match} league={page.game === 'lol'} />
          ))}
        </div>
      )}
      {filtered.length > shown && (
        <Button variant="quiet" className="m-2" onClick={() => setShown(shown + 20)}>
          {t('Stat_Older')}
        </Button>
      )}
    </Card>
  );
}

/** For the overview: the last game together and the week in a few numbers. */
export function StatsGlance({ group, aside }: { group: Group; aside: ReactNode }) {
  const t = useText();
  const { queries, format } = useServer();
  const { data } = useQuery({ ...queries.groupStats(group.id), enabled: group.statsGames.length > 0 });
  const all = data?.games.flatMap((page) => page.matches.map((match) => ({ match, game: page.game }))) ?? [];
  const [last] = all.toSorted((a, b) => Date.parse(b.match.startedAt) - Date.parse(a.match.startedAt));
  if (!last) return null;
  const week = together(
    all.map(({ match }) => match).filter((match) => Date.parse(match.startedAt) > Date.now() - 7 * 86_400_000),
  );
  return (
    <Card className="overflow-hidden">
      <div className="flex min-h-8 items-center gap-3 px-4 pt-4 md:px-5">
        <h2 className="flex-1 text-heading font-semibold">{t('Stat_LastGame')}</h2>
        {aside}
      </div>
      {week.won + week.lost > 0 && (
        <p className="px-4 text-small text-text-subtle md:px-5">
          {t('Stat_ThisWeek', week.won, week.won + week.lost, format.percent(rate(week.won, week.won + week.lost)))}
        </p>
      )}
      <div className="mt-3 border-t border-border">
        <MatchRow groupId={group.id} match={last.match} league={last.game === 'lol'} />
      </div>
    </Card>
  );
}
