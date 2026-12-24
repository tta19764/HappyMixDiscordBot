import { useState } from 'react';
import { type AppealState, appealPenalty, type CoinLine } from '@/api/generated';
import { useChange } from './changes';
import { useServer, useText } from './server';
import { Badge, Confirm } from './ui';

/** How the appeal of a penalty stands. */
export function AppealBadge({ state }: { state: AppealState | null }) {
  const t = useText();
  if (!state || state === 'possible') return null;
  return (
    <Badge tone={state === 'overturned' ? 'good' : state === 'open' ? 'info' : 'plain'}>
      {t(`Coin_Appeal_${state}`)}
    </Badge>
  );
}

/** Asks before a penalty is appealed, as losing the vote costs coins. */
export function useAppeal(days: number) {
  const t = useText();
  const { server } = useServer();
  const [asked, setAsked] = useState<CoinLine>();
  const appeal = useChange<CoinLine>({
    send: ({ id }) => appealPenalty({ path: { guildId: server.id }, body: { entryId: id }, throwOnError: true }),
    done: () => t('Coin_Appealed'),
    after: () => setAsked(undefined),
    parts: [['coins'], ['home', 'yours'], ['navigation'], ['plan', 'votes']],
  });
  return {
    ask: setAsked,
    dialog: asked && (
      <Confirm
        open
        close={() => setAsked(undefined)}
        title={t('Coin_AppealAsk')}
        body={[
          t('Coin_AppealBody'),
          t('Coin_AppealRisk', t.count('Coins', -asked.amount)),
          t('Coin_AppealOnce', days),
        ].join('\n\n')}
        action={t('Coin_Appeal')}
        busy={appeal.isPending}
        onConfirm={() => appeal.mutate(asked)}
      />
    ),
  };
}
