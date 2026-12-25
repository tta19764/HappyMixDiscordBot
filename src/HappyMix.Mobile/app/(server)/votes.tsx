import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { useServer, useText } from '../../src/server';
import { BackButton, Button, Empty, Loaded, Screen, Segments, Txt } from '../../src/ui';
import { VoteCard } from '../../src/VoteCard';

export default function Votes() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.votes);
  const [view, setView] = useState<'open' | 'ended'>('open');
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Polls_Title')}</Txt>
      <Button kind="primary" icon="plus" onPress={() => router.push('/new-vote')}>
        {t('Vote_Start')}
      </Button>
      <Segments
        value={view}
        onChange={setView}
        options={[
          { value: 'open', label: `${t('Vote_Active')}${query.data?.open.length ? ` ${query.data.open.length}` : ''}` },
          { value: 'ended', label: t('Vote_Results') },
        ]}
      />
      <Loaded query={query}>
        {(votes) =>
          votes[view].length === 0 ? (
            <Empty title={t(view === 'open' ? 'Vote_EmptyTitle' : 'Vote_NoResults')} />
          ) : (
            votes[view].map((vote) => (
              <VoteCard key={vote.pollId} vote={vote} ended={view === 'ended'} coins={votes.coins} />
            ))
          )
        }
      </Loaded>
    </Screen>
  );
}
