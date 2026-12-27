import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Note } from '@/admin/parts';
import type { ServerStatsPage, StatsGame } from '@/api/generated';
import { RiotNotice } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { Button, Card, LinkButton } from '@/components/ui';
import { MatchRow } from '@/groups/MatchRow';
import { Lists, Players } from '@/groups/StatsTab';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { SeasonNotes, SeasonPicker } from './SeasonPicker';
import type { Season } from './seasons';

/** One game's stats of everyone on the server who shares them. */
export function ServerStats({ game, season }: { game: StatsGame; season?: Season }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.serverStats(game, season))} skeleton="h-120">
      {(stats) => <Stats stats={stats} season={season} />}
    </Loaded>
  );
}

function Stats({ stats, season }: { stats: ServerStatsPage; season: Season | undefined }) {
  const t = useText();
  const { server } = useServer();
  const { page } = stats;
  const mine = `/app/servers/${server.id}/my-games`;
  return (
    <div className="page-in space-y-5">
      {!stats.enabled && <Note tone="warn">{t('Gf_Off')}</Note>}
      <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
        <p className="min-w-0 flex-1 basis-60 text-text-muted">
          {t(stats.youShare ? (stats.linked ? 'Gf_YouShare' : 'Gf_YouNeedAccount') : 'Gf_YouDontShare')}
        </p>
        <LinkButton href={`${mine}/${stats.youShare && !stats.linked ? 'accounts' : 'stats'}`}>
          <Icon name={stats.youShare && !stats.linked ? 'links' : 'stats'} />
          {t(stats.youShare && !stats.linked ? 'Mg_ToAccounts' : 'Gf_MyStats')}
        </LinkButton>
      </Card>
      {page.cards.length === 0 ? (
        <Empty title={t('Gf_Nobody')} body={t('Gf_NobodyBody')} />
      ) : (
        <>
          {page.season && (
            <div className="space-y-3">
              <SeasonPicker choice={page.season} asked={season} />
              <SeasonNotes choice={page.season} />
            </div>
          )}
          <Players page={page} />
          <Lists matches={page.matches} />
          <Latest stats={stats} />
        </>
      )}
      {page.game === 'lol' && <RiotNotice />}
    </div>
  );
}

function Latest({ stats: { page } }: { stats: ServerStatsPage }) {
  const t = useText();
  const { person } = useServer();
  const [who, setWho] = useState('');
  const [shown, setShown] = useState(10);
  const people = [...new Set(page.cards.map((card) => card.userId))].toSorted((a, b) =>
    person(a).name.localeCompare(person(b).name),
  );
  const matches = page.matches.filter((match) => !who || match.players.some((player) => player.userId === who));
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <h2 className="flex-1 text-heading font-semibold">{t('Gf_Matches')}</h2>
        {people.length > 1 && (
          <select
            aria-label={t('Stat_WhoPlayed')}
            value={who}
            onChange={(event) => setWho(event.target.value)}
            className={cn(inputClass, 'w-auto max-w-full')}
          >
            <option value="">{t('Gf_Everyone')}</option>
            {people.map((id) => (
              <option key={id} value={id}>
                {person(id).name}
              </option>
            ))}
          </select>
        )}
      </div>
      {matches.length === 0 ? (
        <p className="px-4 pb-4 text-text-muted">{t(page.season?.chosen ? 'Season_NoTogether' : 'Stat_NoMatches')}</p>
      ) : (
        <div className="border-t border-border">
          {matches.slice(0, shown).map((match) => (
            <MatchRow key={match.id} everyone match={match} league={page.game === 'lol'} />
          ))}
        </div>
      )}
      {matches.length > shown && (
        <div className="border-t border-border p-3">
          <Button className="w-full" onClick={() => setShown(shown + 20)}>
            {t('Stat_Older')}
          </Button>
        </div>
      )}
    </Card>
  );
}
