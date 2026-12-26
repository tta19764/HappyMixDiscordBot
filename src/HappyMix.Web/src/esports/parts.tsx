import { useState } from 'react';
import type { EsportsSeries, SeriesMap, SeriesTeam } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { BrandIcon, MapBadge } from '@/components/Logos';
import { brandOf } from '@/components/pictured';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

/** A team's logo as it is, or its short name when there is none. */
export function TeamLogo({
  team,
  className,
}: {
  team: { name: string; acronym: string | null; imageUrl: string | null };
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cn('grid size-8 shrink-0 place-items-center', className)}>
      {team.imageUrl && !broken ? (
        <img
          src={team.imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="size-full object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-full place-items-center rounded-control bg-surface-2 text-[0.625rem] font-semibold text-text-muted"
        >
          {(team.acronym || team.name).slice(0, 4).toLocaleUpperCase()}
        </span>
      )}
    </span>
  );
}

/** The provider didn't answer; administrators read why. */
export function Failure({ reason }: { reason: string | null }) {
  const t = useText();
  return <Empty title={t('Es_Failed')} body={reason ? t('Es_FailedAdmin', reason) : t('Es_FailedBody')} />;
}

/** One map or game: its name and the rounds, the winner's first letter in bold when rounds aren't told. */
export function MapChip({ map, teams }: { map: SeriesMap; teams: SeriesTeam[] }) {
  const t = useText();
  const { format } = useServer();
  const winner = teams.find((team) => team.id === map.winnerId);
  return (
    <li className="flex items-center gap-2 rounded-control border border-border px-2 py-1 text-caption">
      <MapBadge name={map.name} className="size-5" />
      <span className="text-text-muted">{map.name ?? t('Happening_Map', map.number)}</span>
      {map.rounds.length === 2 ? (
        <span className="font-mono">
          <b className={cn('font-normal', map.winnerId === teams[0]?.id && 'font-semibold text-mint')}>
            {map.rounds[0]}
          </b>
          :
          <b className={cn('font-normal', map.winnerId === teams[1]?.id && 'font-semibold text-mint')}>
            {map.rounds[1]}
          </b>
        </span>
      ) : (
        <span className="font-medium">
          {map.live ? t('Happening_Live') : winner ? winner.acronym || winner.name : '—'}
          {map.seconds !== null && <span className="text-text-subtle">, {format.seconds(map.seconds)}</span>}
        </span>
      )}
    </li>
  );
}

const host = (url: string) => new URL(url).hostname.replace('www.', '');

/** One series: who plays, when or how it went, and bets. */
export function SeriesCard({
  series,
  team: ours,
  onBet,
  showDay,
}: {
  series: EsportsSeries;
  /** The team the page is about. */
  team?: number;
  onBet?: (series: EsportsSeries) => void;
  showDay?: boolean;
}) {
  const t = useText();
  const { format } = useServer();
  const { state, start, teams, winnerId, bets } = series;
  const live = state === 'live';
  const staked = bets?.teams.reduce((sum, item) => sum + item.staked, 0) ?? 0;
  const slots = [teams[0], teams[1]];
  return (
    <Card
      className={cn(
        'flex w-full min-w-0 flex-col gap-3 p-4',
        live && 'border-danger-line',
        ours !== undefined &&
          winnerId !== null &&
          (winnerId === ours ? 'border-l-3 border-l-mint' : 'border-l-3 border-l-danger'),
      )}
    >
      <div className="flex items-start gap-3">
        {series.leagueImageUrl && (
          <TeamLogo team={{ name: series.league, acronym: null, imageUrl: series.leagueImageUrl }} />
        )}
        <p className="min-w-0 flex-1 text-small text-text-muted">
          <span className="block truncate font-medium text-text">
            {[series.league, series.season].filter(Boolean).join(' ')}
          </span>
          <span className="block truncate">
            {[series.stage ?? series.tournament, series.bestOf && t('Next_BestOf', series.bestOf)]
              .filter(Boolean)
              .join(', ')}
          </span>
        </p>
        {live ? (
          <Badge tone="live">{t('Happening_Live')}</Badge>
        ) : state === 'canceled' ? (
          <Badge>{t('Es_Canceled')}</Badge>
        ) : (
          <time dateTime={start ?? undefined} className="shrink-0 text-right text-small tabular-nums">
            {start ? (
              <>
                {showDay && <span className="block text-text-muted">{format.shortDate(start)}</span>}
                <b className="font-semibold">{format.time(start)}</b>
              </>
            ) : (
              <span className="text-text-muted">{t('Es_NoTime')}</span>
            )}
          </time>
        )}
      </div>
      <ul className="space-y-2">
        {slots.map((team, index) => {
          const stake = bets?.teams.find((item) => item.teamId === team?.id);
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a series always has two places.
              key={index}
              className={cn(
                'flex min-h-8 items-center gap-3',
                (!team || (winnerId !== null && winnerId !== team.id)) && 'text-text-muted',
              )}
            >
              {team ? (
                <TeamLogo team={team} />
              ) : (
                <span className="size-8 shrink-0 rounded-control border border-border-strong border-dashed" />
              )}
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate', team && winnerId !== team.id ? 'font-medium' : 'font-semibold')}>
                  {team?.name ?? t('Es_Tbd')}
                </span>
                {stake && stake.mine > 0 && (
                  <span className="flex items-center gap-1 text-caption text-warn">
                    <Icon name="coin" className="size-3.5" />
                    {t('Es_Mine', t.count('Coins', stake.mine))}
                  </span>
                )}
              </span>
              {stake && stake.pays !== null && (
                <span
                  title={t(bets?.left == null ? 'Es_PaysHelp' : 'Es_PaysFixed')}
                  className="text-small text-text-muted tabular-nums"
                >
                  ×{format.number(stake.pays, 2)}
                </span>
              )}
              {team?.score != null && (
                <b className={cn('font-mono text-xl font-semibold', winnerId === team.id && 'text-mint')}>
                  {team.score}
                </b>
              )}
            </li>
          );
        })}
      </ul>
      {bets?.noCoefficient && <p className="text-small text-text-subtle">{t('Es_NoCoefficient')}</p>}
      {series.maps.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {series.maps.map((map) => (
            <MapChip key={map.number} map={map} teams={teams} />
          ))}
        </ul>
      )}
      {(bets || (series.streams.length > 0 && state !== 'finished')) && (
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {bets && staked > 0 && (
            <span className="mr-auto text-small text-text-muted">{t('Es_Staked', t.count('Coins', staked))}</span>
          )}
          <span className="ml-auto flex flex-wrap gap-2">
            {state !== 'finished' &&
              series.streams.slice(0, 1).map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="icon-host inline-flex min-h-9.5 items-center gap-2 rounded-control border border-border-strong px-3 text-small font-medium hover:border-border-hover hover:bg-hover max-md:min-h-11"
                >
                  {brandOf(url) ? <BrandIcon of={url} /> : <Icon name="monitor" />}
                  {t('Es_Watch')}
                  <span className="sr-only">{host(url)}</span>
                </a>
              ))}
            {bets?.open && onBet && (
              <Button variant="primary" onClick={() => onBet(series)}>
                <Icon name="coin" />
                {t('Es_Bet')}
              </Button>
            )}
          </span>
        </div>
      )}
    </Card>
  );
}
