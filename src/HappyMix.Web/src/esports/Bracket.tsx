import { useCallback, useEffect, useRef, useState } from 'react';
import type { BracketPart, BracketSeries } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { TeamLogo } from './parts';

const seriesId = (id: number) => `series-${id}`;

/** A tournament's playoffs: a column for each round, and lines from each series to the one its winner plays next. */
export function Bracket({
  name,
  parts,
  teams,
  onBet,
}: {
  name: string;
  parts: BracketPart[];
  /** The teams to highlight. */
  teams: number[];
  onBet: (series: BracketSeries['series']) => void;
}) {
  const t = useText();
  const board = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ path: string; ours: boolean }[]>([]);
  const part = (kind: string) => parts.find((item) => item.kind === kind);
  const [upper, lower, final, third] = ['upper', 'lower', 'final', 'third'].map(part);

  const draw = useCallback(() => {
    const area = board.current;
    if (!area) return;
    const origin = area.getBoundingClientRect();
    const boxOf = (id: number) => area.querySelector(`#${seriesId(id)}`)?.getBoundingClientRect();
    setLines(
      parts
        .flatMap(({ rounds }) => rounds.flatMap(({ series }) => series))
        .flatMap(({ series, after }) =>
          after
            .filter(({ loser }) => !loser)
            .flatMap((link) => {
              const from = boxOf(link.seriesId);
              const to = boxOf(series.id);
              if (!from || !to || to.left < from.right) return [];
              const [x1, y1, x2, y2] = [
                from.right - origin.left,
                from.top + from.height / 2 - origin.top,
                to.left - origin.left,
                to.top + to.height / 2 - origin.top,
              ];
              const middle = Math.round((x1 + x2) / 2);
              const before = parts
                .flatMap(({ rounds }) => rounds.flatMap((round) => round.series))
                .find((item) => item.series.id === link.seriesId);
              return [
                {
                  path: `M${x1} ${y1}H${middle}V${y2}H${x2}`,
                  ours: before?.series.winnerId != null && teams.includes(before.series.winnerId),
                },
              ];
            }),
        ),
    );
  }, [parts, teams]);

  useEffect(() => {
    draw();
    if (typeof ResizeObserver === 'undefined' || !board.current) return;
    const observer = new ResizeObserver(draw);
    observer.observe(board.current);
    return () => observer.disconnect();
  }, [draw]);

  const columns = (section: BracketPart | undefined) =>
    section?.rounds.map((round) => (
      <section key={`${section.kind}-${round.number}-${round.title}`} className="flex w-60 shrink-0 flex-col">
        <h3 className="mb-3 rounded-control bg-surface-2 px-3 py-1.5 text-center text-small font-medium text-text-muted">
          {section.kind === 'final'
            ? t('Es_Final')
            : section.kind === 'third'
              ? t('Es_Third')
              : (round.title ?? t('Es_Round', round.number))}
        </h3>
        <div className="flex flex-1 flex-col justify-around gap-4">
          {round.series.map(({ series }) => (
            <BracketCard key={series.id} series={series} ours={teams} onBet={onBet} />
          ))}
        </div>
      </section>
    ));

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide board is scrolled with the keyboard too.
    <section aria-label={name} tabIndex={0} className="overflow-x-auto pb-3 max-md:-mx-4 max-md:px-4">
      <div ref={board} className="relative w-max min-w-full space-y-8">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" fill="none">
          {lines.map(({ path, ours }) => (
            <path
              key={path}
              d={path}
              className={ours ? 'stroke-mint' : 'stroke-border-strong'}
              strokeWidth={ours ? 2 : 1.5}
            />
          ))}
        </svg>
        <div className="space-y-3">
          {lower && <h2 className="text-heading font-semibold">{t('Es_Upper')}</h2>}
          <div className="flex gap-10">
            {columns(upper)}
            {columns(final)}
          </div>
        </div>
        {lower && (
          <div className="space-y-3">
            <h2 className="text-heading font-semibold">{t('Es_Lower')}</h2>
            <div className="flex gap-10">{columns(lower)}</div>
          </div>
        )}
        {third && <div className="flex gap-10">{columns(third)}</div>}
      </div>
    </section>
  );
}

function BracketCard({
  series,
  ours,
  onBet,
}: {
  series: BracketSeries['series'];
  ours: number[];
  onBet: (series: BracketSeries['series']) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const live = series.state === 'live';
  return (
    <article
      id={seriesId(series.id)}
      className={cn(
        'relative rounded-card border bg-surface',
        live
          ? 'border-danger-line'
          : series.teams.some(({ id }) => ours.includes(id))
            ? 'border-c-amber'
            : 'border-border',
      )}
    >
      {[series.teams[0], series.teams[1]].map((team, index) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: a series always has two places.
          key={index}
          className={cn(
            'flex min-h-10 items-center gap-2.5 px-3 text-small not-first:border-t not-first:border-border',
            team && ours.includes(team.id) && 'bg-c-amber/20 shadow-[inset_3px_0_0_var(--hm-c-amber)]',
            (!team || (series.winnerId !== null && series.winnerId !== team.id)) && 'text-text-muted',
          )}
        >
          {team && <TeamLogo team={team} className="size-6" />}
          <span className={cn('min-w-0 flex-1 truncate', team && ours.includes(team.id) && 'font-semibold')}>
            {team?.name ?? t('Es_Tbd')}
          </span>
          {team?.score != null && (
            <b className={cn('font-mono font-semibold', series.winnerId === team.id && 'text-mint')}>{team.score}</b>
          )}
        </div>
      ))}
      <div className="flex min-h-9 items-center gap-2 border-t border-border px-3 text-caption text-text-subtle">
        <span className={cn('flex-1 truncate', live && 'font-medium text-danger')}>
          {live ? t('Happening_Live') : series.start ? format.moment(series.start) : t('Es_NoTime')}
        </span>
        {series.bets?.open && (
          <button
            type="button"
            onClick={() => onBet(series)}
            className="icon-host -mr-1.5 inline-flex min-h-7 items-center gap-1.5 rounded-control border border-border-strong px-2 font-medium text-text hover:border-border-hover hover:bg-hover max-md:min-h-9"
          >
            <span className="sr-only">{series.teams.map(({ name }) => name).join(' – ')}: </span>
            {t('Es_Bet')}
          </button>
        )}
      </div>
    </article>
  );
}
