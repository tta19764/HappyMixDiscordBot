import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { ServerStatsPage, StatsGame } from '@/api/generated';
import type { Season } from '@/features/seasons';
import { Matches } from '../games/Matches';
import { RiotNotice } from '../games/Rank';
import { SeasonPicker } from '../games/Season';
import { Lists, Players } from '../games/Stats';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { Button, Card, Empty, Loaded, Txt } from '../ui';
import { Warning } from './parts';

interface Chosen {
  season?: Season;
  onSeason: (season: Season | undefined) => void;
}

/** One game's stats of everyone on the server who shares them. */
export function ServerStats({ game, ...chosen }: { game: StatsGame } & Chosen) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.serverStats(game, chosen.season))}>
      {(stats) => <Stats stats={stats} {...chosen} />}
    </Loaded>
  );
}

function Stats({ stats, season, onSeason }: { stats: ServerStatsPage } & Chosen) {
  const t = useText();
  const { page } = stats;
  const needsAccount = stats.youShare && !stats.linked;
  return (
    <>
      {!stats.enabled && <Warning>{t('Gf_Off')}</Warning>}
      <Card style={{ gap: 12 }}>
        <Txt tone="muted">
          {t(needsAccount ? 'Gf_YouNeedAccount' : stats.youShare ? 'Gf_YouShare' : 'Gf_YouDontShare')}
        </Txt>
        <Button
          icon={needsAccount ? 'links' : 'stats'}
          onPress={() => router.push(needsAccount ? '/accounts' : { pathname: '/my-games', params: { tab: 'stats' } })}
        >
          {t(needsAccount ? 'Mg_ToAccounts' : 'Gf_MyStats')}
        </Button>
      </Card>
      {page.cards.length === 0 ? (
        <Empty title={t('Gf_Nobody')} body={t('Gf_NobodyBody')} />
      ) : (
        <>
          {page.season && <SeasonPicker choice={page.season} asked={season} onChange={onSeason} />}
          <Players page={page} />
          <Lists matches={page.matches} />
          <Latest stats={stats} />
        </>
      )}
      {page.game === 'lol' && <RiotNotice />}
    </>
  );
}

function Latest({ stats: { page } }: { stats: ServerStatsPage }) {
  const t = useText();
  const { person } = useServer();
  const [who, setWho] = useState('');
  const people = [...new Set(page.cards.map((card) => card.userId))]
    .map((id) => ({ value: id, label: person(id).name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const matches = page.matches.filter((match) => !who || match.players.some((player) => player.userId === who));
  return (
    <>
      <Txt size="heading">{t('Gf_Matches')}</Txt>
      {people.length > 1 && (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Stat_WhoPlayed')}
            value={who}
            onChange={setWho}
            options={[{ value: '', label: t('Gf_Everyone') }, ...people]}
          />
        </View>
      )}
      {matches.length === 0 ? (
        <Txt tone="muted">{t(page.season?.chosen ? 'Season_NoTogether' : 'Stat_NoMatches')}</Txt>
      ) : (
        <Matches key={`${who}-${page.season?.chosen}`} everyone matches={matches} league={page.game === 'lol'} />
      )}
    </>
  );
}
