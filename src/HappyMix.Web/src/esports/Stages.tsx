import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { EsportsSeries, EsportsStagesPage, TournamentStage, TournamentStages } from '@/api/generated';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { BetSheet } from './BetSheet';
import { Bracket } from './Bracket';
import type { EsportsGame } from './EsportsPage';
import { Failure, TeamLogo } from './parts';

const titleOf = ({ name, season }: TournamentStages) => [name, season].filter(Boolean).join(' ');

/** Every tournament followed teams play in: its groups and its whole playoffs, with those teams highlighted. */
export function Stages({ game }: { game: EsportsGame }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.esportsStages(game))} skeleton="h-120">
      {(page) => <Tournaments page={page} game={game} />}
    </Loaded>
  );
}

function Tournaments({ page, game }: { page: EsportsStagesPage; game: EsportsGame }) {
  const t = useText();
  const { server } = useServer();
  const [chosen, setChosen] = useState<string>();
  const [betting, setBetting] = useState<EsportsSeries>();
  if (page.failed) return <Failure reason={page.reason} />;
  if (!page.follows)
    return <Empty title={t('Es_NoTeams')} body={t(server.administrator ? 'Es_NoTeamsAdmin' : 'Es_NoTeamsBody')} />;
  const tournament = page.tournaments.find((item) => titleOf(item) === chosen) ?? page.tournaments[0];
  if (!tournament) return <Empty title={t('Es_NoStages')} body={t('Es_NoStagesBody')} />;
  return (
    <div className="page-in space-y-6">
      {page.tournaments.length > 1 && (
        <fieldset
          aria-label={t('Es_Tournaments')}
          className="grid auto-rows-fr grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]"
        >
          {page.tournaments.map((item) => (
            <button
              key={titleOf(item)}
              type="button"
              aria-pressed={item === tournament}
              onClick={() => setChosen(titleOf(item))}
              className="flex min-h-13 min-w-0 items-center gap-3 rounded-card border border-border-strong bg-surface px-3 text-left font-medium transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
            >
              <TeamLogo team={{ name: item.name, acronym: null, imageUrl: item.imageUrl }} />
              <span className="min-w-0 flex-1 truncate">{titleOf(item)}</span>
              {item.live && <Badge tone="live">{t('Es_Running')}</Badge>}
            </button>
          ))}
        </fieldset>
      )}
      <div>
        <h2 className="text-[1.25rem]/7 font-semibold">{titleOf(tournament)}</h2>
        <p className="mt-1 text-text-muted">{t('Es_Highlighted')}</p>
      </div>
      <StageList stages={tournament.stages} teams={tournament.teams} onBet={setBetting} />
      <BetSheet game={game} series={betting} balance={page.balance ?? 0} close={() => setBetting(undefined)} />
    </div>
  );
}

/** Where one team stands now: its group's table, or the playoffs it is in. */
export function TeamStages({
  game,
  team,
  onBet,
}: {
  game: EsportsGame;
  team: number;
  onBet: (series: EsportsSeries) => void;
}) {
  const t = useText();
  const { queries } = useServer();
  // The team's results show without it, so an error here stays quiet.
  const { data } = useQuery(queries.esportsStages(game));
  return data?.tournaments.map((tournament) => {
    const own = tournament.stages.filter((stage) => stage.teams.includes(team));
    // A finished group says little once the playoffs have begun.
    const playoffs = own.filter((stage) => stage.playoffs && stage.bracket.length > 0);
    const shown = playoffs.length > 0 ? playoffs : own.filter((stage) => !stage.playoffs);
    return (
      shown.length > 0 && (
        <section key={titleOf(tournament)} aria-label={t('Es_NowIn', titleOf(tournament))} className="space-y-3">
          <h2 className="text-heading font-semibold">{t('Es_NowIn', titleOf(tournament))}</h2>
          <StageList stages={shown} teams={[team]} onBet={onBet} />
        </section>
      )
    );
  });
}

function StageList({
  stages,
  teams,
  onBet,
}: {
  stages: TournamentStage[];
  teams: number[];
  onBet: (series: EsportsSeries) => void;
}) {
  const t = useText();
  const groups = stages.filter((stage) => !stage.playoffs);
  const playoffs = stages.filter((stage) => stage.playoffs);
  const tables = groups.length > 0 && (
    <div key="groups" className={cn('grid grid-cols-1 items-start gap-4', groups.length > 1 && 'xl:grid-cols-2')}>
      {groups.map((stage) => (
        <Group key={stage.id} stage={stage} teams={teams} />
      ))}
    </div>
  );
  const brackets = playoffs.map((stage) => (
    <section key={stage.id} aria-label={stage.name} className="min-w-0 space-y-3">
      <StageTitle stage={stage} />
      {stage.bracket.length > 0 ? (
        <Bracket name={stage.name} parts={stage.bracket} teams={teams} onBet={onBet} />
      ) : (
        <Unknown failed={stage.failed} text={t('Es_BracketUnknown')} />
      )}
    </section>
  ));
  // What is being played comes first.
  const begun = playoffs.some((stage) => stage.live);
  return <div className="space-y-6">{begun ? [brackets, tables] : [tables, brackets]}</div>;
}

function StageTitle({ stage }: { stage: TournamentStage }) {
  const t = useText();
  const { format } = useServer();
  return (
    <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
      {stage.name}
      {stage.start && (
        <span className="text-small font-normal text-text-muted">
          {format.dayShortMonth(stage.start)}
          {stage.end && ` – ${format.dayShortMonth(stage.end)}`}
        </span>
      )}
      {stage.live && <Badge tone="live">{t('Es_Running')}</Badge>}
    </h3>
  );
}

function Unknown({ failed, text }: { failed: boolean; text: string }) {
  const t = useText();
  return (
    <p className="rounded-card border border-border bg-surface p-4 text-text-muted">
      {failed ? t('Es_StageFailed') : text}
    </p>
  );
}

function Group({ stage, teams }: { stage: TournamentStage; teams: number[] }) {
  const t = useText();
  const draws = stage.table.some((row) => row.draws > 0);
  const cell = 'px-2 py-2 text-right tabular-nums';
  return (
    <section aria-label={stage.name} className="min-w-0 space-y-3">
      <StageTitle stage={stage} />
      {stage.table.length === 0 ? (
        <Unknown failed={stage.failed} text={t('Es_GroupUnknown')} />
      ) : (
        <div className="overflow-hidden rounded-card border border-border-strong bg-surface">
          <table className="w-full table-fixed text-small">
            <thead className="bg-surface-2 text-caption text-text-muted">
              <tr>
                <th scope="col" className="w-10 py-2 pl-3 text-left font-medium">
                  <span aria-hidden="true">#</span>
                  <span className="sr-only">{t('Es_Place')}</span>
                </th>
                <th scope="col" className="px-2 py-2 text-left font-medium">
                  {t('Es_Team')}
                </th>
                <th scope="col" className={cn(cell, 'w-20 font-medium')}>
                  {t('Es_Series')}
                </th>
                <th scope="col" className={cn(cell, 'w-18 pr-3 font-medium')}>
                  {t('Es_Maps')}
                </th>
              </tr>
            </thead>
            <tbody>
              {stage.table.map((row) => {
                const ours = teams.includes(row.team.id);
                return (
                  <tr
                    key={row.team.id}
                    data-ours={ours || undefined}
                    className="border-t border-border data-ours:bg-c-amber/20 data-ours:font-semibold"
                  >
                    <td
                      className={cn(
                        'border-l-3 py-2 pl-2.5 tabular-nums',
                        ours ? 'border-c-amber' : 'border-transparent text-text-muted',
                      )}
                    >
                      {row.rank}
                    </td>
                    <th scope="row" className={cn('px-2 py-2 text-left', ours ? 'font-semibold' : 'font-normal')}>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <TeamLogo team={row.team} className="size-6" />
                        <span className="min-w-0 truncate">{row.team.name}</span>
                      </span>
                    </th>
                    <td className={cell}>
                      {row.wins}–{draws && `${row.draws}–`}
                      {row.losses}
                    </td>
                    <td className={cn(cell, 'pr-3 font-normal text-text-muted')}>
                      {row.mapsWon}–{row.mapsLost}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
