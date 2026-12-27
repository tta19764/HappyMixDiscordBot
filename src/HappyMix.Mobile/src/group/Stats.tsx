import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type GroupPage, type GroupStatsPages, refreshMyStats, type StatsGame } from '@/api/generated';
import type { Season } from '@/features/seasons';
import { useGroupChange } from '../changes';
import { Matches } from '../games/Matches';
import { RiotNotice } from '../games/Rank';
import { SeasonPicker } from '../games/Season';
import { GameChoice, Lists, Players, Summary } from '../games/Stats';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { Button, Card, Empty, Loaded, Segments, Txt } from '../ui';

interface Chosen {
  season: Season | undefined;
  onSeason: (season: Season | undefined) => void;
}

export function Stats({ group, ...chosen }: { group: GroupPage } & Chosen) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.groupStats(group.id, chosen.season))}>
      {(stats) => <Numbers group={group} stats={stats} {...chosen} />}
    </Loaded>
  );
}

/** How the group's members play, and their games together. */
function Numbers({ group, stats, season, onSeason }: { group: GroupPage; stats: GroupStatsPages } & Chosen) {
  const t = useText();
  const { server, session, format } = useServer();
  const [game, setGame] = useState<StatsGame | undefined>(season ? 'cs2' : undefined);
  const [days, setDays] = useState<'30' | '7'>('30');
  const [who, setWho] = useState<'' | 'me' | 'full'>('');
  const refresh = useGroupChange({
    parts: [['groups', group.id, 'stats']],
    send: () => refreshMyStats({ path: { guildId: server.id, groupId: group.id }, throwOnError: true }),
    done: () => t('Stat_DoneRefresh'),
  });
  const page = stats.games.find((item) => item.game === game) ?? stats.games[0];
  if (!page) return <Empty title={t('Stat_NoGameTitle')} body={t('Stat_NoGameBody')} />;
  // A season has its own dates.
  const since = page.season?.chosen ? 0 : Date.now() - Number(days) * 86_400_000;
  const matches = page.matches.filter((match) => Date.parse(match.startedAt) >= since);
  const filtered = matches.filter((match) => {
    const members = new Set(match.players.flatMap((player) => player.userId ?? []));
    return who === 'full' ? members.size >= 5 : !who || members.has(session.userId);
  });
  const mine = page.cards.find((card) => card.userId === session.userId);
  const needsLink = stats.isMember && !(page.game === 'lol' ? stats.riotLinked : stats.steamLinked);
  return (
    <>
      <GameChoice games={stats.games.map((item) => item.game)} value={page.game} onChange={setGame} />
      {page.season && <SeasonPicker choice={page.season} asked={season} onChange={onSeason} />}
      {!page.season?.chosen && (
        <Segments
          value={days}
          onChange={setDays}
          options={(['30', '7'] as const).map((value) => ({ value, label: t.count('Stat_Days', Number(value)) }))}
        />
      )}
      {needsLink ? (
        <Card style={{ gap: 12 }}>
          <Txt tone="muted">{t(page.game === 'lol' ? 'Stat_LinkRiot' : 'Stat_LinkSteam')}</Txt>
          <Button icon="links" onPress={() => router.push('/accounts')}>
            {t('Mg_Accounts')}
          </Button>
        </Card>
      ) : (
        stats.isMember && !stats.youShare && <Txt tone="muted">{t('Stat_NotSharing')}</Txt>
      )}
      <Summary matches={matches} />
      <Players key={page.game} page={page} />
      <Lists matches={matches} />
      <Txt size="heading">{t('Stat_Together')}</Txt>
      {matches.length > 0 && (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Stat_WhoPlayed')}
            value={who}
            onChange={setWho}
            options={[
              { value: '', label: t('Stat_AnyMembers') },
              { value: 'me', label: t('Stat_WithMe') },
              { value: 'full', label: t('Stat_FullTeam') },
            ]}
          />
        </View>
      )}
      {filtered.length === 0 ? (
        <Txt tone="muted">{t(page.season?.chosen && !who ? 'Season_NoTogether' : 'Stat_NoMatches')}</Txt>
      ) : (
        <Matches
          key={`${page.game}-${who}-${page.season?.chosen}`}
          matches={filtered}
          groupId={group.id}
          league={page.game === 'lol'}
        />
      )}
      {stats.isMember && (
        <Button icon="refresh" busy={refresh.isPending} onPress={() => refresh.mutate()}>
          {t('Stat_Refresh')}
        </Button>
      )}
      {mine?.updatedAt && (
        <Txt size="small" tone="subtle">
          {t('Stat_Updated', format.ago(mine.updatedAt))}
        </Txt>
      )}
      {page.game === 'lol' && <RiotNotice />}
    </>
  );
}
