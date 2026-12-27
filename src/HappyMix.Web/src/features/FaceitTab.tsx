import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Fold, Note } from '@/admin/parts';
import {
  type FaceitPage,
  type FaceitPlayer,
  type FaceitRoomPage,
  type FaceitRoomTeam,
  findFaceitRoom,
  postFaceitMaps,
  type TeamMap,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { DayLine } from '@/components/DayLine';
import { RankPicture, rankPictures } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { MapBadge } from '@/components/Logos';
import { Badge, Button, Card, LinkButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { ChannelSheet } from '@/plan/ChannelSheet';
import { Empty, Field, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  duels,
  type EloOrder,
  inOrder,
  type MapMark,
  markOf,
  roomStatus,
  signed,
  sparkline,
  standing,
  withPlayer,
} from './faceit';
import { SeasonChanges, SeasonNotes, SeasonPicker } from './SeasonPicker';
import { chosenSeason, type Season, seasonFacts } from './seasons';

const views = { team: 'Fc_Team', elo: 'Yours_EloName', room: 'Fc_Room' } as const;
type View = keyof typeof views;

/** FACEIT for the server: maps for a team, everyone's Elo by day, and the opponents of a match. */
export function FaceitTab({ season }: { season: Season | undefined }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.faceit(season))} skeleton="h-120">
      {(page) => <Open page={page} season={season} />}
    </Loaded>
  );
}

function Open({ page, season }: { page: FaceitPage; season: Season | undefined }) {
  const t = useText();
  const { server, session } = useServer();
  const [view, setView] = useState<View>('team');
  const mine = page.players.some((player) => player.userId === session.userId);
  const [team, setTeam] = useState<string[]>(mine ? [session.userId] : []);
  return (
    <div className="page-in space-y-5">
      {!page.enabled && <Note tone="warn">{t('Gf_Off')}</Note>}
      <Segments
        label={t('Fc_Tab')}
        value={view}
        onChange={setView}
        options={(Object.keys(views) as View[]).map((value) => ({ value, label: t(views[value]) }))}
      />
      {page.season && view !== 'room' && (
        <div className="space-y-3">
          <SeasonPicker choice={page.season} asked={season} />
          {page.season.chosen !== null && <SeasonNotes choice={page.season} />}
        </div>
      )}
      {!mine && view !== 'room' && (
        <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
          <p className="min-w-0 flex-1 basis-60 text-text-muted">{t('Fc_NotHere')}</p>
          <LinkButton href={`/app/servers/${server.id}/my-games/stats`}>
            <Icon name="stats" />
            {t('Gf_MyStats')}
          </LinkButton>
        </Card>
      )}
      {view === 'room' ? (
        <Room />
      ) : page.players.length === 0 ? (
        <Empty title={t('Gf_Nobody')} body={t('Gf_NobodyBody')} />
      ) : view === 'elo' ? (
        <Elo page={page} />
      ) : (
        <Team page={page} team={team} onChange={setTeam} />
      )}
    </div>
  );
}

const Level = ({ level, className }: { level: number | null; className?: string }) => {
  const pictures = rankPictures('cs2', {
    dota: null,
    cs2: { level, elo: null, winRate: null, recent: null },
    lol: null,
  });
  return pictures.length > 0 ? <RankPicture pictures={pictures} className={cn('size-7', className)} /> : null;
};

function Team({ page, team, onChange }: { page: FaceitPage; team: string[]; onChange: (team: string[]) => void }) {
  const t = useText();
  const { person, format, queries, server } = useServer();
  const season = chosenSeason(page.season);
  const maps = useQuery(queries.faceitMaps(team, season));
  const [posting, setPosting] = useState(false);
  return (
    <>
      <Block
        title={t('Fc_Who')}
        aside={<span className="text-small text-text-subtle">{t('Fc_WhoHint', page.teamSize)}</span>}
      >
        <ul className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
          {page.players.map((player) => {
            const { name, avatarUrl } = person(player.userId);
            const chosen = team.includes(player.userId);
            return (
              <li key={player.userId}>
                <button
                  type="button"
                  aria-pressed={chosen}
                  disabled={!chosen && team.length >= page.teamSize}
                  onClick={() => onChange(withPlayer(team, player.userId, page.teamSize))}
                  className="flex min-h-13 w-full items-center gap-3 rounded-control border border-border-strong px-3 py-1.5 text-left transition-colors duration-120 hover:bg-hover disabled:opacity-50 disabled:hover:bg-transparent aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
                >
                  <Avatar id={player.userId} name={name} url={avatarUrl} className="size-8" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{name}</span>
                    <span className="block text-caption text-text-subtle">
                      {standing(t, player, format.number, season !== 'all' && season !== page.season?.current)}
                    </span>
                  </span>
                  <Level level={player.level} />
                </button>
              </li>
            );
          })}
        </ul>
      </Block>
      {team.length === 0 ? (
        <Empty title={t('Fc_NoneChosen')} body={t('Fc_NoneChosenBody')} />
      ) : (
        <Loaded query={maps} skeleton="h-120">
          {(found) => (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
                <h2 className="min-w-0 flex-1 text-heading font-semibold">
                  {t('Fc_Team')}
                  {found.elo !== null && (
                    <span className="block text-small font-normal text-text-muted">
                      {t('Fc_TeamElo', format.number(found.elo))}
                    </span>
                  )}
                </h2>
                <Button className="max-sm:w-full" onClick={() => setPosting(true)}>
                  <Icon name="news" />
                  {t('Cb_Post')}
                </Button>
              </div>
              <ol>
                {found.maps.map((map, index) => (
                  <MapRow
                    key={map.id}
                    map={map}
                    mark={markOf(index, found.maps.length, found.marked)}
                    players={page.players}
                  />
                ))}
              </ol>
            </Card>
          )}
        </Loaded>
      )}
      {posting && (
        <ChannelSheet
          title={t('Cb_Post')}
          lead={t('Fc_PostLead')}
          send={(channelId) =>
            postFaceitMaps({
              path: { guildId: server.id },
              body: { channelId, members: team, season: String(season) },
              throwOnError: true,
            })
          }
          close={() => setPosting(false)}
        />
      )}
      <Fold title={t('Fc_ExplainTitle')}>
        <div className="max-w-prose space-y-3 text-text-muted">
          <p>{t('Fc_Explain1')}</p>
          <p>{season === 'all' ? t('Fc_Explain2') : t('Season_Explain', season)}</p>
        </div>
      </Fold>
    </>
  );
}

const Mark = ({ mark }: { mark: MapMark }) => {
  const t = useText();
  return mark ? (
    <Badge tone={mark === 'pick' ? 'good' : 'warn'}>{t(mark === 'pick' ? 'Fc_Pick' : 'Fc_Ban')}</Badge>
  ) : null;
};

function MapRow({ map, mark, players }: { map: TeamMap; mark: MapMark; players: FaceitPlayer[] }) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <li className="grid gap-x-4 gap-y-2 border-t border-border px-4 py-3 first:border-t-0 md:grid-cols-[13rem_9rem_minmax(0,1fr)] md:items-center">
      <div className="flex items-center gap-2.5">
        <MapBadge name={map.name} />
        <h3 className="font-semibold">{map.name}</h3>
        <Mark mark={mark} />
      </div>
      <p>
        <b className={cn('font-semibold tabular-nums', map.rating >= 50 && 'text-mint')}>
          ≈ {format.percent(map.rating)}
        </b>
        <span className="text-caption text-text-subtle max-md:ml-2 md:block">{t('Fc_Expected')}</span>
      </p>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-small">
        {map.players.map((item) => {
          const player = players.find(({ faceitId }) => faceitId === item.faceitId);
          if (!player) return null;
          const { name, avatarUrl } = person(player.userId);
          return (
            <li key={item.faceitId} className="flex items-center gap-2">
              <Avatar id={player.userId} name={name} url={avatarUrl} className="size-6" />
              <span className="sr-only">{name}: </span>
              {item.winRate === null ? (
                <span className="text-text-subtle">{t('Fc_NoGames')}</span>
              ) : (
                <span>
                  <b className="font-semibold tabular-nums">{format.percent(item.winRate)}</b>{' '}
                  <span className="text-text-subtle">{t.count('Stat_Games', item.games)}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}

function Elo({ page }: { page: FaceitPage }) {
  const t = useText();
  const [order, setOrder] = useState<EloOrder>('elo');
  const chosen = page.season?.chosen ?? null;
  const over = chosen !== null && chosen !== page.season?.current;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <h2 className="min-w-0 flex-1 text-heading font-semibold">{t('Yours_EloName')}</h2>
        {!over && (
          <Segments
            label={t('Fc_SortBy')}
            value={order}
            onChange={setOrder}
            options={[
              { value: 'elo', label: t('Yours_EloName') },
              { value: 'week', label: t('Fc_SortWeek') },
            ]}
          />
        )}
      </div>
      <ol>
        {inOrder(page.players, over ? 'elo' : order).map((player, index) => (
          <EloRow key={player.userId} player={player} place={index + 1} season={chosen !== null} over={over} />
        ))}
      </ol>
      <p className="border-t border-border px-4 py-3 text-small text-text-subtle">
        {chosen === null ? t('Fc_HistoryNote', page.historyDays) : t('Season_EloDays')}
      </p>
    </Card>
  );
}

function EloRow({
  player,
  place,
  season,
  over,
}: {
  player: FaceitPlayer;
  place: number;
  /** The numbers are of one season, */
  season: boolean;
  /** which has ended. */
  over: boolean;
}) {
  const t = useText();
  const { person, format } = useServer();
  const { name, avatarUrl } = person(player.userId);
  const [open, setOpen] = useState(false);
  const { elo, level, levelTo, week, month, history } = player;
  const beside = history.length < 2;
  const next =
    elo !== null && levelTo !== null && level !== null && t('Fc_ToNext', format.number(levelTo - elo), level + 1);
  const change = (value: number | null, text: 'Fc_InWeek' | 'Fc_InMonth') =>
    value !== null && (
      <span className={cn('whitespace-nowrap tabular-nums', value > 0 ? 'text-mint' : 'text-text-muted')}>
        {t(text, signed(value, format.number))}
      </span>
    );
  return (
    <li className="border-t border-border first:border-t-0">
      <div className="grid grid-cols-[1.5rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[1.5rem_auto_minmax(0,1fr)_9rem_10rem_11rem]">
        <span className="text-right text-small text-text-subtle tabular-nums">{place}</span>
        <PersonButton id={player.userId} tabIndex={-1} aria-hidden="true" className="rounded-full">
          <Avatar id={player.userId} name={name} url={avatarUrl} className="size-9" />
        </PersonButton>
        <div className="min-w-0">
          <h3 className="flex font-semibold">
            <PersonButton id={player.userId} className="hover:underline">
              <PersonName id={player.userId} />
            </PersonButton>
          </h3>
          <a
            href={player.url}
            target="_blank"
            rel="noreferrer"
            className="block truncate text-small text-text-subtle underline-offset-3 hover:text-text hover:underline"
          >
            {player.nickname}
          </a>
        </div>
        <div className="flex items-center justify-end gap-2.5 md:order-last">
          <span className="text-right">
            {elo === null && !over ? (
              <span className="block text-small text-text-muted">{t('Fc_NoRank')}</span>
            ) : (
              <b className="block text-heading font-semibold tabular-nums">{elo === null ? '—' : format.number(elo)}</b>
            )}
            {next && <span className="block text-caption text-text-subtle max-md:hidden">{next}</span>}
          </span>
          <Level level={level} className="size-9" />
        </div>
        <p className="flex flex-col text-small max-md:col-span-2 max-md:col-start-3 max-md:empty:hidden max-md:flex-row max-md:flex-wrap max-md:gap-x-4">
          {change(week, 'Fc_InWeek')}
          {change(month, 'Fc_InMonth')}
          {next && <span className="text-text-subtle md:hidden">{next}</span>}
        </p>
        <button
          type="button"
          aria-expanded={open}
          aria-label={t('Fc_HistoryOf', name)}
          onClick={() => setOpen(!open)}
          className={cn(
            'flex h-10 items-center gap-2 rounded-control px-2 text-text-subtle transition-colors duration-120 hover:bg-hover hover:text-text',
            // Without a line to draw, the arrow stands next to the numbers.
            beside
              ? 'max-md:order-last max-md:col-start-4 max-md:justify-self-end'
              : 'max-md:col-span-2 max-md:col-start-3',
          )}
        >
          {history.length > 1 && (
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="h-6 min-w-0 flex-1 overflow-visible"
            >
              <polyline
                points={sparkline(history.slice(-30).map((day) => day.elo))}
                fill="none"
                strokeWidth="1.5"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-mint-fill"
              />
            </svg>
          )}
          <Icon name={open ? 'up' : 'chevron'} className="ml-auto" />
        </button>
        <div
          className={cn(
            'col-start-3 space-y-1 text-small md:order-last md:col-end-7',
            beside ? 'col-end-4' : 'col-end-5',
          )}
        >
          <Numbers player={player} season={season} />
          {player.before && <SeasonChanges now={player} before={player.before} />}
        </div>
      </div>
      {open && (
        <div className="page-in px-4 pb-4 md:pl-13">
          {history.length > 1 ? (
            <DayLine
              days={history.map((day) => ({ day: day.day, value: day.elo }))}
              label={t('Fc_HistoryOf', name)}
              text={(value) => format.number(value)}
            />
          ) : (
            <p className="text-text-muted">{t(over ? 'Season_NoElo' : 'Fc_HistoryEmpty')}</p>
          )}
        </div>
      )}
    </li>
  );
}

/** Matches, wins, K/D and damage of a season or of all time in one line. */
function Numbers({ player, season }: { player: FaceitPlayer; season: boolean }) {
  const t = useText();
  const { format } = useServer();
  return (
    <p className={cn(player.matches === 0 && 'text-text-subtle')}>
      {player.matches === 0 && season ? t('Season_None') : seasonFacts(t, format, player).join(' · ')}
    </p>
  );
}

function Room() {
  const t = useText();
  const { server } = useServer();
  const [link, setLink] = useState('');
  const [room, setRoom] = useState<FaceitRoomPage>();
  const find = useChange<string>({
    refresh: [],
    send: async (wanted) =>
      setRoom(
        (await findFaceitRoom({ path: { guildId: server.id }, body: { link: wanted }, throwOnError: true })).data,
      ),
  });
  return (
    <>
      <Card className="p-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            find.mutate(link.trim());
          }}
        >
          <Field label={t('Fc_Link')} hint={t('Fc_LinkHint')} className="min-w-0 flex-1 basis-80">
            <input
              required
              maxLength={300}
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://www.faceit.com/en/cs2/room/1-…"
              className={inputClass}
            />
          </Field>
          <Button type="submit" variant="primary" busy={find.isPending} className="max-sm:w-full sm:mb-6">
            <Icon name="search" />
            {t('Fc_Check')}
          </Button>
        </form>
        <p className="mt-3 text-small text-text-subtle">{t('Season_Room')}</p>
      </Card>
      {room && (
        <Match
          key={room.matchId}
          room={room}
          again={
            <Button busy={find.isPending} onClick={() => find.mutate(room.matchId)}>
              {t('Fc_CheckAgain')}
            </Button>
          }
        />
      )}
    </>
  );
}

function Match({ room, again }: { room: FaceitRoomPage; again: ReactNode }) {
  const t = useText();
  const { format } = useServer();
  const [chosen, setChosen] = useState<number>();
  const ours = chosen ?? room.ours ?? 0;
  const [us, them] = [room.teams[ours], room.teams[1 - ours]] as [FaceitRoomTeam, FaceitRoomTeam];
  const { maps, marked } = duels(us.maps, them.maps);
  const unknown = room.teams.flatMap((team) => team.players).filter((player) => !player.known).length;
  const status = roomStatus(room.status);
  return (
    <div className="page-in space-y-5">
      <Card className="flex flex-wrap items-end gap-x-6 gap-y-3 p-4">
        <div className="min-w-0 max-w-full">
          <span className="mb-1.5 block text-small font-medium">{t('Fc_Side')}</span>
          <Segments
            label={t('Fc_Side')}
            value={String(ours)}
            onChange={(side) => setChosen(Number(side))}
            options={room.teams.map((team, index) => ({ value: String(index), label: team.name || index + 1 }))}
          />
        </div>
        <p className="min-w-0 flex-1 pb-2 text-text-muted">
          {[status && t(status), room.map && t('Fc_OnMap', room.map)].filter(Boolean).join(' · ')}
        </p>
        <div className="flex gap-2">
          {again}
          <LinkButton href={room.url} target="_blank" rel="noreferrer">
            <Icon name="external" />
            {t('Fc_Open')}
          </LinkButton>
        </div>
      </Card>
      {unknown > 0 && <Note tone="warn">{t('Fc_Partly', unknown)}</Note>}
      {maps.length > 0 && (
        <Card className="overflow-hidden">
          <h2 className="border-b border-border px-4 py-3 text-heading font-semibold">{t('Fc_VoteTitle')}</h2>
          <ol>
            {maps.map((map, index) => (
              <li
                key={map.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-border px-4 py-3 first:border-t-0 md:grid-cols-[13rem_7rem_7rem_minmax(0,1fr)]"
              >
                <div className="flex items-center gap-2.5 max-md:col-span-2">
                  <MapBadge name={map.name} />
                  <h3 className="font-semibold">{map.name}</h3>
                  <Mark mark={markOf(index, maps.length, marked)} />
                </div>
                <span className="tabular-nums max-md:hidden">{t('Fc_Us', format.percent(map.ours))}</span>
                <span className="text-text-muted tabular-nums max-md:hidden">
                  {t('Fc_Them', format.percent(map.theirs))}
                </span>
                <span className="text-small text-text-muted tabular-nums md:hidden">
                  {t('Fc_Us', format.percent(map.ours))} · {t('Fc_Them', format.percent(map.theirs))}
                </span>
                <b className={cn('font-semibold', map.edge > 0 ? 'text-mint' : 'font-normal text-text-muted')}>
                  {map.edge === 0
                    ? t('Fc_Even')
                    : t(map.edge > 0 ? 'Fc_Better' : 'Fc_Worse', format.percent(Math.abs(map.edge)))}
                </b>
              </li>
            ))}
          </ol>
        </Card>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Side title={t('Fc_Side')} team={us} />
        <Side title={t('Fc_Room')} team={them} />
      </div>
      <p className="text-small text-text-subtle">{t('Fc_Explain2')}</p>
    </div>
  );
}

function Side({ title, team }: { title: string; team: FaceitRoomTeam }) {
  const t = useText();
  const { format, person } = useServer();
  return (
    <Card className="overflow-hidden">
      <h2 className="px-4 py-3 text-heading font-semibold">
        {title}
        <span className="block truncate text-small font-normal text-text-muted">
          {[team.name, team.elo !== null && t('Fc_TeamElo', format.number(team.elo))].filter(Boolean).join(' · ')}
        </span>
      </h2>
      <ul>
        {team.players.map((player) => (
          <li key={player.faceitId} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
            <Level level={player.level} />
            <div className="min-w-0 flex-1">
              <a
                href={player.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate font-medium underline-offset-3 hover:underline"
              >
                {player.nickname}
              </a>
              {player.userId && (
                <span className="block truncate text-caption text-text-subtle">{person(player.userId).name}</span>
              )}
            </div>
            <div className="text-right text-small">
              <span className="block tabular-nums">
                {player.elo !== null ? t('Yours_Elo', format.number(player.elo)) : player.known ? t('Fc_NoRank') : '—'}
              </span>
              <span className="block text-caption text-text-subtle tabular-nums">
                {player.known
                  ? [
                      player.winRate !== null && format.percent(player.winRate),
                      player.killDeath !== null && `K/D ${format.number(player.killDeath, 2)}`,
                      t.count('Stat_Games', player.matches),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : t('Fc_NoNumbers')}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
