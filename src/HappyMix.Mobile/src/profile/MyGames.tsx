import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type MyProfile, saveMyStatsSharing } from '@/api/generated';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import { Badge, Button, Confirm, Picture, Section, Toggle, Txt } from '../ui';

/** Game accounts and whether stats are shared. */
export function MyGames({ mine }: { mine: MyProfile }) {
  const t = useText();
  const { server, session, queries, format } = useServer();
  const [asking, setAsking] = useState(false);
  const share = useChange<boolean>({
    parts: [['profiles'], ['cards'], ['home'], ['groups']],
    send: (shares) => saveMyStatsSharing({ path: { guildId: server.id }, body: { shares }, throwOnError: true }),
    done: (shares) => t(shares ? 'Prof_StatsOn' : 'Prof_StatsOff'),
    show: (sharesStats, set) =>
      set(queries.profile(session.userId), (page) => ({ ...page, mine: page.mine && { ...page.mine, sharesStats } })),
  });
  return (
    <Section title={t('Prof_Games')}>
      {mine.steam.length === 0 && (
        <Txt size="small" tone="muted">
          {t('Prof_NoSteam')}
        </Txt>
      )}
      {mine.steam.map((account) => (
        <View key={account.url} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Picture id={account.url} name={account.name} url={account.avatarUrl} size={36} />
          <View style={{ flex: 1 }}>
            <Txt lines={1}>{account.name}</Txt>
            <Txt size="small" tone="subtle">
              {['Steam', account.label, account.isMain && t('Rec_Main').toLocaleLowerCase()]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
          </View>
          <Badge tone={account.verified ? 'good' : 'warn'}>
            {t(account.verified ? 'Rec_Verified' : 'Rec_NotVerified')}
          </Badge>
        </View>
      ))}
      <Toggle
        label={t('Prof_ShareStats')}
        hint={t('Prof_ShareStatsHint')}
        value={mine.sharesStats}
        disabled={share.isPending}
        onChange={(shares) => (shares ? share.mutate(true) : setAsking(true))}
      />
      <Txt size="small" tone="subtle">
        {t('Prof_GamesCount', format.number(mine.wantedGames), format.number(mine.games))}
      </Txt>
      <Button icon="games" onPress={() => router.push('/my-games')}>
        {t('Games_Title')}
      </Button>
      <Button icon="links" onPress={() => router.push('/accounts')}>
        {t('Prof_Accounts')}
      </Button>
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
