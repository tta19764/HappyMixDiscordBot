import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { GameAccounts } from '../../src/accounts/GameAccounts';
import { MyAccounts } from '../../src/accounts/MyAccounts';
import { useText } from '../../src/server';
import { BackButton, Screen, Segments, Txt } from '../../src/ui';

/** One's own accounts: in games, and other Discord ones. */
export default function Accounts({ first }: { first?: 'discord' }) {
  const t = useText();
  const { tab: asked = first } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'games' | 'discord'>(asked === 'discord' ? 'discord' : 'games');
  return (
    <Screen>
      <BackButton to="/me" />
      <Txt size="title">{t('Prof_Accounts')}</Txt>
      <Segments
        value={tab}
        onChange={setTab}
        options={[
          { value: 'games', label: t('Area_Games') },
          { value: 'discord', label: 'Discord' },
        ]}
      />
      {tab === 'games' ? <GameAccounts /> : <MyAccounts />}
    </Screen>
  );
}
