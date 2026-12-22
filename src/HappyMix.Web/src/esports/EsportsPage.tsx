import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import type { EsportsSeries, EsportsTeams, TeamTournament } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import { Badge, Bar, Card, LinkButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Empty, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { BetSheet } from './BetSheet';
import { Bracket } from './Bracket';
import { SeriesCard, TeamLogo } from './parts';
import { byDay, record, share } from './series';

export const esportsGames = ['cs2', 'dota-2'] as const;
export type EsportsGame = (typeof esportsGames)[number];
const names: Record<EsportsGame, string> = { cs2: 'CS2', 'dota-2': 'Dota 2' };
const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Es_Week'],
  ['teams', 'Es_Teams'],
  ['playoffs', 'Es_Playoffs'],
];

/** The followed teams of one game: this week, each team's results and the playoffs it is in. */
export function EsportsPage({
  game,
  tab,
  team,
}: {
  game: EsportsGame;
  tab: string | undefined;
  team: number | undefined;
}) {
  const t = useText();
  const { server } = useServer();
  const navigate = useNavigate();
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  return (
    <>
      <PageHead
        title={t('Esports_Title')}
        lead={t('Es_Lead')}
        aside={
          <div className="flex flex-wrap gap-3">
            <Segments
              label={t('Es_Game')}
              value={game}
              options={esportsGames.map((value) => ({ value, label: names[value] }))}
              onChange={(value) =>
                void navigate({
                  to: '/servers/$serverId/esports/{-$game}/{-$tab}',
                  params: { serverId: server.id, game: value, tab: open },
                  search: {},
                })
              }
            />
            {server.administrator && (
              <LinkButton href={`/app/servers/${server.id}/settings#cfg-${game === 'cs2' ? 'cs2' : 'dota2'}`}>
                <Icon name="settings" />
                {t('Es_ChooseTeams')}
              </LinkButton>
            )}
          </div>
        }
      />
      <Tabs
        label={`${t('Esports_Title')}, ${names[game]}`}
        page={`esports/${game}`}
        search={team ? `?team=${team}` : ''}
        open={open}
        items={tabs.map(([key, label]) => ({ key, label: t(label) }))}
      />
      {open ? <Teams key={game} game={game} team={team} view={open} /> : <Week key={game} game={game} />}
    </>
  );
}

function Failure({ reason }: { reason: string | null }) {
  const t = useText();
  return <Empty title={t('Es_Failed')} body={reason ? t('Es_FailedAdmin', reason) : t('Es_FailedBody')} />;
}

const grid = 'grid auto-rows-fr grid-cols-1 gap-3 lg:grid-cols-2';

function Week({ game }: { game: EsportsGame }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const [betting, setBetting] = useState<EsportsSeries>();
  return (
    <Loaded query={useQuery(queries.esportsWeek(game))} skeleton="h-120">
      {(week) => {
        if (week.failed) return <Failure reason={week.reason} />;
        if (week.series.length === 0)
          return (
            <Empty title={t('Es_WeekEmpty')} body={t('Es_WeekEmptyBody')}>
              <LinkButton href={`/app/servers/${server.id}/esports/${game}/teams`}>{t('Es_SeeTeams')}</LinkButton>
            </Empty>
          );
        const live = week.series.filter(({ state }) => state === 'live');
        const rest = byDay(
          week.series.filter(({ state }) => state !== 'live'),
          format.dateOf,
        );
        const today = format.dateOf(new Date());
        const coming = rest.filter(([day]) => !day || day >= today);
        const past = rest.filter(([day]) => day && day < today);
        const days = (list: typeof rest) =>
          list.map(([day, series]) => (
            <section key={day} aria-label={day ? format.fullDay(new Date(`${day}T12:00:00Z`)) : t('Es_NoTime')}>
              <h2 className="mb-3 flex items-baseline gap-2 text-heading font-semibold">
                {day ? format.fullDay(new Date(`${day}T12:00:00Z`)) : t('Es_NoTime')}
                {day === today && <Badge tone="info">{t('Today')}</Badge>}
              </h2>
              <ul className={grid}>
                {series.map((item) => (
                  <li key={item.id} className="flex min-w-0">
                    <SeriesCard series={item} onBet={setBetting} />
                  </li>
                ))}
              </ul>
            </section>
          ));
        return (
          <div className="page-in space-y-7">
            {live.length > 0 && (
              <section aria-label={t('Es_Now')}>
                <h2 className="mb-3 text-heading font-semibold">{t('Es_Now')}</h2>
                <ul className={grid}>
                  {live.map((item) => (
                    <li key={item.id} className="flex min-w-0">
                      <SeriesCard series={item} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {days(coming)}
            {past.length > 0 && (
              <details className="group" open={live.length === 0 && coming.length === 0}>
                <summary className="icon-host mb-4 flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-card border border-border bg-surface px-4 font-medium hover:border-border-hover">
                  <span className="flex-1">{t('Es_Earlier')}</span>
                  <Icon name="chevron" className="text-text-subtle group-open:rotate-180" />
                </summary>
                <div className="space-y-7">{days(past.toReversed())}</div>
              </details>
            )}
            <BetSheet game={game} series={betting} balance={week.balance ?? 0} close={() => setBetting(undefined)} />
          </div>
        );
      }}
    </Loaded>
  );
}

function Teams({ game, team, view }: { game: EsportsGame; team: number | undefined; view: string }) {
  const t = useText();
  const { server, queries } = useServer();
  const [betting, setBetting] = useState<EsportsSeries>();
  return (
    <Loaded query={useQuery(queries.esportsTeams(game, team))} skeleton="h-120">
      {(data) => {
        if (data.selected === null)
          return (
            <Empty title={t('Es_NoTeams')} body={t(server.administrator ? 'Es_NoTeamsAdmin' : 'Es_NoTeamsBody')} />
          );
        const page = `/app/servers/${server.id}/esports/${game}/${view}`;
        return (
          <div className="page-in space-y-5">
            {data.followed.length > 1 && (
              <nav
                aria-label={t('Es_Teams')}
                className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]"
              >
                {data.followed.map((item) => (
                  <AppLink
                    key={item.id}
                    href={`${page}?team=${item.id}`}
                    aria-current={item.id === data.selected ? 'true' : undefined}
                    className="flex min-h-13 min-w-0 items-center gap-3 rounded-card border border-border bg-surface px-3 font-medium hover:border-border-hover aria-[current=true]:border-brand aria-[current=true]:ring-1 aria-[current=true]:ring-brand aria-[current=true]:ring-inset"
                  >
                    <TeamLogo team={item} />
                    <span className="min-w-0 truncate">{item.name}</span>
                  </AppLink>
                ))}
              </nav>
            )}
            {data.failed ? (
              <Failure reason={data.reason} />
            ) : view === 'playoffs' ? (
              data.bracket ? (
                <>
                  <h2 className="text-heading font-semibold">{data.bracket.tournament}</h2>
                  <Bracket bracket={data.bracket} team={data.selected} onBet={setBetting} />
                </>
              ) : (
                <Empty title={t('Es_NoBracket')} body={t('Es_NoBracketBody')} />
              )
            ) : (
              <Team data={data} team={data.selected} onBet={setBetting} />
            )}
            <BetSheet game={game} series={betting} balance={data.balance ?? 0} close={() => setBetting(undefined)} />
          </div>
        );
      }}
    </Loaded>
  );
}

function Team({ data, team, onBet }: { data: EsportsTeams; team: number; onBet: (series: EsportsSeries) => void }) {
  const t = useText();
  const { format } = useServer();
  const total = record(data.recent, team);
  const name = data.followed.find(({ id }) => id === team);
  const figures: [string, string, number][] = [
    [t('Es_Series'), `${total.won}–${total.lost}`, share(total.won, total.lost)],
    [t('Es_Maps'), `${total.mapsWon}–${total.mapsLost}`, share(total.mapsWon, total.mapsLost)],
  ];
  return (
    <>
      <Card className="grid gap-5 p-4 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] md:p-5">
        <div className="flex min-w-0 items-center gap-4">
          {name && <TeamLogo team={name} className="size-14 text-body" />}
          <div className="min-w-0">
            <h2 className="truncate text-[1.375rem]/8 font-semibold">{name?.name}</h2>
            <p className="text-small text-text-muted">{t('Es_LastOf', data.recent.length)}</p>
          </div>
        </div>
        {figures.map(([label, value, won]) => (
          <div key={label} className="min-w-0 border-border md:border-l md:pl-5">
            <span className="text-small text-text-muted">{label}</span>
            <p className="mb-1.5 flex items-baseline gap-2">
              <b className="text-heading font-semibold tabular-nums">{value}</b>
              <span className="text-small text-text-muted">{format.percent(won)}</span>
            </p>
            <Bar value={won / 100} tone="good" />
          </div>
        ))}
        <div className="min-w-0 border-border md:border-l md:pl-5">
          <span className="text-small text-text-muted">{t('Es_Form')}</span>
          <ol className="mt-1.5 flex flex-wrap gap-1">
            {data.recent
              .filter(({ winnerId }) => winnerId !== null)
              .toReversed()
              .map((series) => {
                const won = series.winnerId === team;
                const other = series.teams.find(({ id }) => id !== team);
                return (
                  <li
                    key={series.id}
                    title={other?.name}
                    className={cn(
                      'grid size-6 place-items-center rounded-control text-caption font-semibold',
                      won ? 'bg-mint-tint text-mint' : 'bg-danger-tint text-danger',
                    )}
                  >
                    {t(won ? 'Es_W' : 'Es_L')}
                    <span className="sr-only">, {other?.name}</span>
                  </li>
                );
              })}
          </ol>
        </div>
      </Card>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <SeriesList title={t('Es_Next')} none={t('Es_NoNext')} series={data.upcoming} onBet={onBet} />
          <SeriesList title={t('Es_Recent')} none={t('Es_NoRecent')} series={data.recent} team={team} />
        </div>
        <div className="space-y-5">
          {total.maps.length > 0 && (
            <Block title={t('Es_MapPool')}>
              <ul className="space-y-3">
                {total.maps.map((map) => (
                  <li key={map.name}>
                    <p className="mb-1 flex items-baseline gap-2 text-small">
                      <span className="flex-1 font-medium">{map.name}</span>
                      <span className="text-text-muted tabular-nums">
                        {map.won}–{map.lost}
                      </span>
                      <span className="w-10 text-right tabular-nums">{format.percent(share(map.won, map.lost))}</span>
                    </p>
                    <Bar value={share(map.won, map.lost) / 100} tone="good" />
                  </li>
                ))}
              </ul>
            </Block>
          )}
          {!data.mapDetails && <p className="px-1 text-small text-text-muted">{t('Es_NoMapDetails')}</p>}
          <Block title={t('Es_Tournaments')}>
            {data.tournaments.length === 0 ? (
              <p className="text-text-muted">{t('Es_NoTournaments')}</p>
            ) : (
              <ul className="space-y-2">
                {data.tournaments.map((item) => (
                  <Tournament key={item.id} item={item} />
                ))}
              </ul>
            )}
          </Block>
        </div>
      </div>
    </>
  );
}

function SeriesList({
  title,
  none,
  series,
  ...rest
}: {
  title: string;
  none: string;
  series: EsportsSeries[];
  team?: number;
  onBet?: (series: EsportsSeries) => void;
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-3 text-heading font-semibold">{title}</h2>
      {series.length === 0 ? (
        <p className="rounded-card border border-border bg-surface p-4 text-text-muted">{none}</p>
      ) : (
        <ul className={grid}>
          {series.map((item) => (
            <li key={item.id} className="flex min-w-0">
              <SeriesCard series={item} showDay {...rest} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The prize as the provider writes it: 1250000 United States Dollar. */
const prize = (text: string, number: (value: number) => string) => text.replace(/\d+/, (sum) => number(Number(sum)));

function Tournament({ item }: { item: TeamTournament }) {
  const t = useText();
  const { format } = useServer();
  return (
    <li className="flex gap-3 rounded-control border border-border p-3">
      <TeamLogo team={{ name: item.league, acronym: null, imageUrl: item.imageUrl }} className="size-9" />
      <div className="min-w-0 flex-1 text-small text-text-muted">
        <b className="block font-medium text-text">{[item.league, item.season].filter(Boolean).join(' ')}</b>
        <span className="block">
          {[
            item.name,
            item.tier && t('Es_Tier', item.tier.toUpperCase()),
            item.teams > 0 && t.count('Es_TeamCount', item.teams),
          ]
            .filter(Boolean)
            .join(', ')}
        </span>
        {item.start && (
          <span className="block">
            {format.dayShortMonth(item.start)}
            {item.end && ` – ${format.dayShortMonth(item.end)}`}
          </span>
        )}
        {item.prize && <span className="block">{prize(item.prize, format.number)}</span>}
      </div>
      {item.live && (
        <span>
          <Badge tone="live">{t('Es_Running')}</Badge>
        </span>
      )}
    </li>
  );
}
