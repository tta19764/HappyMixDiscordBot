import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useServer, useText } from '../../../src/server';
import { Empty, Loaded, Screen, Segments, SiteButton, Txt } from '../../../src/ui';
import { VoteCard } from '../../../src/VoteCard';

export default function Votes() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.votes);
  const [view, setView] = useState<'open' | 'ended'>('open');
  return (
    <Screen onRefresh={query.refetch}>
      <Txt size="title">{t('Polls_Title')}</Txt>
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
            votes[view].map((vote) => <VoteCard key={vote.pollId} vote={vote} ended={view === 'ended'} />)
          )
        }
      </Loaded>
      <SiteButton path="votes">{`${t('Vote_Start')}: ${t('Mobile_OpenSite').toLocaleLowerCase()}`}</SiteButton>
    </Screen>
  );
}
