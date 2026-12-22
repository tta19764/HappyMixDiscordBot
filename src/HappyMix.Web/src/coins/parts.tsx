import { useState } from 'react';
import { type AppealState, appealPenalty, type CoinLine } from '@/api/generated';
import { Badge } from '@/components/ui';
import { Confirm } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

export const refresh = [['coins'], ['home', 'yours'], ['navigation']];

/** How the appeal of a penalty stands. */
export function AppealBadge({ state }: { state: AppealState | null }) {
  const t = useText();
  if (state === null || state === 'possible') return null;
  return (
    <Badge tone={state === 'overturned' ? 'good' : state === 'open' ? 'info' : undefined}>
      {t(`Coin_Appeal_${state}`)}
    </Badge>
  );
}

/** Asks before one's own penalty is appealed, as losing the vote costs coins. */
export function useAppeal(days: number) {
  const t = useText();
  const { server } = useServer();
  const [asked, setAsked] = useState<CoinLine>();
  const appeal = useChange<CoinLine>({
    refresh: [...refresh, ['plan', 'votes']],
    send: ({ id }) => appealPenalty({ path: { guildId: server.id }, body: { entryId: id }, throwOnError: true }),
    done: 'Coin_Appealed',
    after: () => setAsked(undefined),
  });
  return {
    ask: setAsked,
    dialog: asked && (
      <Confirm
        open
        close={() => setAsked(undefined)}
        title={t('Coin_AppealAsk')}
        action={t('Coin_Appeal')}
        busy={appeal.isPending}
        onConfirm={() => appeal.mutate(asked)}
      >
        <p>{t('Coin_AppealBody')}</p>
        <p>{t('Coin_AppealRisk', t.count('Coins', -asked.amount))}</p>
        <p className="text-small">{t('Coin_AppealOnce', days)}</p>
      </Confirm>
    ),
  };
}
