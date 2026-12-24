import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Guests, Members, Queue, Regulars } from '../../src/admin/Membership';
import { Head } from '../../src/admin/parts';
import { useServer, useText } from '../../src/server';
import { BackButton, Loaded, Screen, Segments } from '../../src/ui';

const tabs = ['queue', 'regulars', 'members', 'guests'] as const;
type Tab = (typeof tabs)[number];

/** Who joined and waits for a decision, the regulars, the other members and temporary guests. */
export default function Membership() {
  const t = useText();
  const { queries } = useServer();
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(tabs.find((value) => value === asked) ?? 'queue');
  const query = useQuery(queries.membership);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Head title={t('Newcomers_Title')} lead={t('Mbr_Lead')} />
      <Loaded query={query}>
        {(board) => (
          <>
            <Segments
              value={tab}
              onChange={setTab}
              options={[
                { value: 'queue', label: `${t('Mbr_Queue')} (${board.queue.length})` },
                { value: 'regulars', label: `${t('Mbr_Regulars')} (${board.regulars.length})` },
                { value: 'members', label: `${t('Mbr_Members')} (${board.members.length})` },
                {
                  value: 'guests',
                  label: `${t('Mbr_Guests')} (${board.temporary.filter((item) => !item.goneAt).length})`,
                },
              ]}
            />
            {tab === 'queue' && <Queue board={board} />}
            {tab === 'regulars' && <Regulars board={board} />}
            {tab === 'members' && <Members ids={board.members} />}
            {tab === 'guests' && <Guests board={board} />}
          </>
        )}
      </Loaded>
    </Screen>
  );
}
