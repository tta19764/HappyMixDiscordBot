import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  type MyStatsPages,
  readMyStatsAgain,
  type StatsGame,
  saveMyStatsSharing,
  showMyStatsAccount,
} from '@/api/generated';
import type { Season } from '@/features/seasons';
import { states } from '@/groups/statNames';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import { Button, Card, Confirm, Empty, Loaded, Section, Toggle, Txt } from '../ui';
import { Matches } from './Matches';
import { RiotNotice } from './Rank';
import { SeasonPicker } from './Season';
import { GameChoice, PlayerCard } from './Stats';

const parts = [['my-games'], ['profiles'], ['cards'], ['home'], ['groups']];

interface Chosen {
  season: Season | undefined;
  onSeason: (season: Season | undefined) => void;
}

/** One's own numbers in games, and who sees them. */
export function MyStats({ season, onSeason }: Chosen) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.myStats(season))}>
      {(stats) => (
        <>
          <Own stats={stats} season={season} onSeason={onSeason} />
          <Sharing stats={stats} season={season} />
        </>
      )}
    </Loaded>
  );
}

function Own({ stats, season, onSeason }: { stats: MyStatsPages } & Chosen) {
  const t = useText();
  const { server, format } = useServer();
  const [game, setGame] = useState<StatsGame | undefined>(season ? 'cs2' : undefined);
  // The first game with numbers opens first; a link with a season is about Counter-Strike 2.
  const best = stats.games.find((item) => item.cards.some((card) => card.state === 'ready')) ?? stats.games[0];
  const page = stats.games.find((item) => item.game === game) ?? best;
  const again = useChange({
    parts,
    send: () => readMyStatsAgain({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Stat_DoneRefresh'),
  });
  if (!stats.shares || !page)
    return (
      <>
        <Empty
          title={t('Mg_ShareOffTitle')}
          body={t(stats.accounts.length === 0 ? 'Mg_NeedAccount' : 'Mg_ShareOffBody')}
        />
        {stats.accounts.length === 0 && (
          <Button icon="links" onPress={() => router.push('/accounts')}>
            {t('Mg_ToAccounts')}
          </Button>
        )}
      </>
    );
  const missing = page.cards.filter((card) => card.state !== 'ready');
  const updated = page.cards.find((card) => card.updatedAt)?.updatedAt;
  return (
    <>
      <GameChoice games={stats.games.map((item) => item.game)} value={page.game} onChange={setGame} />
      {page.season && <SeasonPicker choice={page.season} asked={season} onChange={onSeason} />}
      {page.cards
        .filter((card) => card.state === 'ready')
        .map((card) => (
          <PlayerCard key={card.label} game={page.game} card={card} />
        ))}
      {missing.length > 0 && (
        <Card style={{ gap: 6 }}>
          {missing.map((card) => (
            <Txt key={card.label} tone="muted">
              {`${card.label ? `${card.label}: ` : ''}${card.state === 'notShared' ? t('Mg_NoCards') : t(states[card.state as keyof typeof states])}`}
            </Txt>
          ))}
        </Card>
      )}
      <Txt size="heading">{t('Mg_Matches')}</Txt>
      {page.matches.length === 0 ? (
        <Txt tone="muted">{t(page.season?.chosen ? 'Season_None' : 'Mg_NoMatches')}</Txt>
      ) : (
        <Matches key={`${page.game}-${page.season?.chosen}`} matches={page.matches} league={page.game === 'lol'} />
      )}
      <Button icon="refresh" busy={again.isPending} onPress={() => again.mutate()}>
        {t('Stat_Refresh')}
      </Button>
      {updated && (
        <Txt size="small" tone="subtle">
          {t('Mg_Updated', format.ago(updated))}
        </Txt>
      )}
      {page.game === 'lol' && <RiotNotice />}
    </>
  );
}

function Sharing({ stats, season }: { stats: MyStatsPages; season: Season | undefined }) {
  const t = useText();
  const { server, queries } = useServer();
  const [asking, setAsking] = useState(false);
  const share = useChange<boolean>({
    parts,
    send: (shares) => saveMyStatsSharing({ path: { guildId: server.id }, body: { shares }, throwOnError: true }),
    done: (shares) => t(shares ? 'Prof_StatsOn' : 'Prof_StatsOff'),
    show: (shares, set) => set(queries.myStats(season), (page) => ({ ...page, shares })),
  });
  const choose = useChange<{ id: string; shows: boolean }>({
    parts,
    send: ({ id, shows }) =>
      showMyStatsAccount({ path: { guildId: server.id, accountId: id }, body: { shows }, throwOnError: true }),
    show: ({ id, shows }, set) =>
      set(queries.myStats(season), (page) => ({
        ...page,
        accounts: page.accounts.map((account) => (account.id === id ? { ...account, shown: shows } : account)),
      })),
  });
  const shownCount = stats.accounts.filter((account) => account.shown).length;
  return (
    <Section title={t('Mg_Sharing')}>
      <Toggle
        label={t('Prof_ShareStats')}
        hint={t('Prof_ShareStatsHint')}
        value={stats.shares}
        disabled={share.isPending}
        onChange={(shares) => (shares ? share.mutate(true) : setAsking(true))}
      />
      {stats.shares && stats.accounts.length > 1 && (
        <View>
          <Txt size="small" bold tone="muted">
            {t('Mg_ShareAccounts')}
          </Txt>
          {stats.accounts.map((account) => (
            <Toggle
              key={account.id}
              label={account.name}
              hint={[
                account.onSteam ? 'Steam' : 'League of Legends',
                account.isMain && t('Rec_Main').toLocaleLowerCase(),
              ]
                .filter(Boolean)
                .join(' · ')}
              value={account.shown}
              disabled={choose.isPending}
              // Without the last account nothing is shared, which also deletes what was saved.
              onChange={(shows) =>
                !shows && shownCount === 1 ? setAsking(true) : choose.mutate({ id: account.id, shows })
              }
            />
          ))}
        </View>
      )}
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Prof_StatsAsk')}
        body={t('Prof_StatsBody')}
        action={t('Mem_StatsAction')}
        onConfirm={() => {
          setAsking(false);
          share.mutate(false);
        }}
      />
    </Section>
  );
}
