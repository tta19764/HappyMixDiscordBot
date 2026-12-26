import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Note, PageHead } from '@/admin/parts';
import type {
  LeaderboardCategory,
  LeaderboardGame,
  LeaderboardKind,
  LeaderboardRank,
  LeaderboardView,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Bar } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { CardEffect } from '@/looks/Dressed';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { boardIcons, titleKeys } from './boards';
import { type Board, boardOf, boards, useScore } from './ranking';

export interface LeaderboardSearch {
  board?: Board;
  period?: 'all';
}

/** This week's and all-time leaders, and the whole ranking of the chosen one. */
export function LeaderboardPage({ board = 'voice', period }: LeaderboardSearch) {
  const t = useText();
  const navigate = useNavigate();
  const { server, queries } = useServer();
  const go = (next: LeaderboardSearch) =>
    void navigate({
      to: '/servers/$serverId/leaderboard',
      params: { serverId: server.id },
      search: { board: board === 'voice' ? undefined : board, period, ...next },
      replace: true,
      resetScroll: false,
    });
  return (
    <>
      <PageHead
        title={t('Lb_Title')}
        lead={t('Rank_Lead')}
        aside={
          <Segments
            label={t('Act_Period')}
            value={period ?? 'week'}
            onChange={(value) => go({ period: value === 'all' ? 'all' : undefined })}
            options={[
              { value: 'week', label: t('Prof_Week') },
              { value: 'all', label: t('Act_Period_all') },
            ]}
          />
        }
      />
      <Loaded query={useQuery(queries.leaderboard)} skeleton="h-120">
        {(view) => (
          <Boards
            view={view}
            chosen={boards[board]}
            week={period !== 'all'}
            choose={(kind) => go({ board: boardOf(kind) })}
          />
        )}
      </Loaded>
    </>
  );
}

const titleOf = (kind: LeaderboardKind, week: boolean) =>
  `Title_${titleKeys[kind]}_${week ? 'week' : 'all'}` as TextKey;
const noon = (day: string) => `${day}T12:00:00Z`;
const later = (day: string, days: number) => new Date(Date.parse(noon(day)) + days * 86_400_000).toISOString();

function Boards({
  view,
  chosen,
  week,
  choose,
}: {
  view: LeaderboardView;
  chosen: LeaderboardKind;
  week: boolean;
  choose: (kind: LeaderboardKind) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const board = view.boards.find(({ kind }) => kind === chosen);
  return (
    <div className="space-y-4">
      <p className="text-small text-text-subtle">
        {week
          ? t(
              'Rank_WeekHint',
              format.dayMonth(noon(view.weekStart)),
              format.dayMonth(later(view.weekStart, 6)),
              format.minutes(view.titleHour * 60),
            )
          : t('Rank_AllHint')}
      </p>
      {view.regularsOnly && <Note>{t('Rank_RegularsOnly')}</Note>}
      <fieldset aria-label={t('Rank_Leaders')} className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {view.boards.map((item) => (
          <Leader key={item.kind} board={item} week={week} chosen={item.kind === chosen} choose={choose} />
        ))}
      </fieldset>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        {board && <Ranking board={board} week={week} view={view} />}
        <div className="grid grid-cols-1 items-start gap-4 md:max-xl:grid-cols-2">
          <TopGames games={week ? view.gamesWeek : view.gamesAllTime} />
          {view.winners.length > 0 && <Winners view={view} />}
        </div>
      </div>
    </div>
  );
}

function Leader({
  board,
  week,
  chosen,
  choose,
}: {
  board: LeaderboardCategory;
  week: boolean;
  chosen: boolean;
  choose: (kind: LeaderboardKind) => void;
}) {
  const t = useText();
  const { person } = useServer();
  const score = useScore();
  const { kind } = board;
  const { top, mine } = week ? board.week : board.allTime;
  const [leader] = top;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={() => choose(kind)}
      className="icon-host relative isolate flex min-w-0 flex-col rounded-card border border-border bg-surface p-3 text-left transition-colors sm:p-4 duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
    >
      {leader && <CardEffect id={leader.userId} className="opacity-40" />}
      <span className="flex items-center gap-2 text-small text-text-muted">
        <Icon name={boardIcons[kind]} className="size-4.5" />
        {t(titleOf(kind, week))}
      </span>
      {/* A burning frame reaches above the picture, and not up to the title. */}
      <span className="mt-5 mb-3 flex min-h-11 w-full items-center gap-3.5">
        {leader ? (
          <>
            <Avatar
              id={leader.userId}
              name={person(leader.userId).name}
              url={person(leader.userId).avatarUrl}
              className="size-11 max-sm:hidden"
            />
            <span className="min-w-0 flex-1">
              <PersonName id={leader.userId} className="font-semibold" />
              <span className="block truncate text-small text-text-muted">
                {score(kind, leader.score, leader.matches)}
                {leader.game && ` · ${leader.game}`}
              </span>
            </span>
          </>
        ) : (
          <span className="text-text-subtle">{t('Rank_Nobody')}</span>
        )}
      </span>
      <span className="mt-auto w-full border-t border-border pt-2.5 text-small text-text-subtle">
        {mine ? (
          <>
            {t('You')}:{' '}
            <b className={cn('font-semibold', mine.place === 1 ? 'text-warn' : 'text-text')}>#{mine.place}</b>
            {mine.place > 1 && `, ${score(kind, mine.score, mine.matches)}`}
          </>
        ) : (
          t('Rank_NotYou')
        )}
      </span>
    </button>
  );
}

const places = ['bg-warn-tint text-warn', 'bg-surface-2 text-text', 'bg-surface-2 text-text'];

function Ranking({ board, week, view }: { board: LeaderboardCategory; week: boolean; view: LeaderboardView }) {
  const t = useText();
  const { kind } = board;
  const { top, mine, people } = week ? board.week : board.allTime;
  const best = Math.max(1, top[0]?.score ?? 1);
  const note =
    kind === 'dotaWinrate'
      ? t.count('Rank_DotaNote', week ? view.weekMatches : view.allTimeMatches)
      : kind === 'games'
        ? t('Rank_GamesNote')
        : kind === 'voice' && t('Rank_VoiceNote');
  return (
    <Block
      title={t(titleOf(kind, week))}
      aside={people > 0 && <span className="text-small text-text-subtle">{t('Act_People', people)}</span>}
    >
      {top.length === 0 ? (
        <p className="text-text-muted">{t('Rank_Empty')}</p>
      ) : (
        <ol className="space-y-1">
          {top.map((rank) => (
            <Rank key={rank.userId} kind={kind} rank={rank} best={best} />
          ))}
          {mine && mine.place > top.length && <Rank kind={kind} rank={mine} best={best} apart />}
        </ol>
      )}
      {note && <p className="mt-4 text-small text-text-subtle">{note}</p>}
    </Block>
  );
}

function Rank({
  kind,
  rank,
  best,
  apart,
}: {
  kind: LeaderboardKind;
  rank: LeaderboardRank;
  best: number;
  apart?: boolean;
}) {
  const t = useText();
  const { session, person } = useServer();
  const score = useScore();
  const { name, avatarUrl } = person(rank.userId);
  const me = rank.userId === session.userId;
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-control border border-transparent px-2 py-2',
        me && 'border-border-strong bg-surface-2',
        apart && 'mt-3',
      )}
    >
      <span
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-control text-small font-semibold tabular-nums',
          places[rank.place - 1] ?? 'text-text-subtle',
        )}
      >
        {rank.place}
      </span>
      <PersonButton id={rank.userId} className="group/person flex flex-1 items-center gap-3">
        <Avatar id={rank.userId} name={name} url={avatarUrl} />
        <span className="min-w-0 flex-1 space-y-1.5">
          <span className="flex items-baseline gap-3">
            <PersonName id={rank.userId} className="flex-1 font-medium group-hover/person:underline">
              {(me || rank.game) && (
                <span className="font-normal text-text-subtle">
                  {[me && `(${t('Plan_You')})`, rank.game && `· ${rank.game}`].filter(Boolean).join(' ')}
                </span>
              )}
            </PersonName>
            <span className="shrink-0 text-small text-text-muted tabular-nums">
              {score(kind, rank.score, rank.matches)}
            </span>
          </span>
          <Bar value={rank.score / best} tone={me ? 'info' : 'plain'} />
        </span>
      </PersonButton>
    </li>
  );
}

function TopGames({ games }: { games: LeaderboardGame[] }) {
  const t = useText();
  const { format } = useServer();
  const most = Math.max(1, games[0]?.seconds ?? 1);
  return (
    <Block title={t('Rank_TopGames')}>
      {games.length === 0 ? (
        <p className="text-text-muted">{t('Rank_Empty')}</p>
      ) : (
        <ol className="space-y-3">
          {games.map((game) => (
            <li key={game.name} className="flex items-center gap-3">
              <span className="grid h-8 w-17 shrink-0 place-items-center overflow-hidden rounded-control bg-surface-2 text-text-subtle">
                {game.imageUrl ? (
                  <img
                    src={game.imageUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                ) : (
                  <Icon name="games" className="size-4.5" />
                )}
              </span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 truncate font-medium">{game.name}</span>
                  <span className="shrink-0 text-small text-text-muted tabular-nums">
                    {format.seconds(game.seconds)}
                  </span>
                </span>
                <Bar value={game.seconds / most} />
                <span className="block text-caption text-text-subtle">{t.count('Rank_Players', game.players)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-4 text-small text-text-subtle">{t('Rank_TopGamesNote')}</p>
    </Block>
  );
}

/** Who got the titles in the last weeks. */
function Winners({ view }: { view: LeaderboardView }) {
  const t = useText();
  const { format } = useServer();
  const score = useScore();
  return (
    <Block title={t('Rank_Winners')}>
      <ol className="space-y-4">
        {view.winners.map((week) => (
          <li key={week.start}>
            <h3 className="mb-1 text-small text-text-subtle">
              {t('Rank_WeekOf', format.dayMonth(noon(week.start)), format.dayMonth(later(week.start, 6)))}
            </h3>
            <ul>
              {week.titles.map((title) => (
                <li key={title.kind} className="flex min-h-9 items-center gap-2.5 text-small">
                  <Icon name={boardIcons[title.kind]} className="size-4.5 text-text-subtle" />
                  <span className="sr-only">{t(titleOf(title.kind, true))}: </span>
                  <PersonButton id={title.userId} className="flex-1 truncate font-medium hover:underline">
                    <PersonName id={title.userId} />
                  </PersonButton>
                  <span className="text-text-muted tabular-nums">{score(title.kind, title.value)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </Block>
  );
}
