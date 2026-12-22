import type { BetState, MyBet } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Card, LinkButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const tones = { open: 'info', won: 'good', lost: undefined, refunded: undefined } as const satisfies Record<
  BetState,
  string | undefined
>;

/** One's bets on esports series, the open ones first. */
export function Bets({ bets }: { bets: MyBet[] }) {
  const t = useText();
  const { server } = useServer();
  const link = (
    <LinkButton href={`/app/servers/${server.id}/esports`}>
      <Icon name="trophy" />
      {t('Coin_BetsLink')}
    </LinkButton>
  );
  if (bets.length === 0)
    return (
      <Empty title={t('Coin_NoBets')} body={t('Coin_BetsLead')}>
        {link}
      </Empty>
    );
  const sorted = bets.toSorted((one, other) => Number(other.state === 'open') - Number(one.state === 'open'));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-text-muted">{t('Coin_BetsLead')}</p>
        {link}
      </div>
      <ul className="grid auto-rows-fr grid-cols-1 gap-3 md:grid-cols-2">
        {sorted.map((bet) => (
          <li key={bet.id} className="flex min-w-0">
            <BetCard bet={bet} />
          </li>
        ))}
      </ul>
    </>
  );
}

function BetCard({ bet }: { bet: MyBet }) {
  const t = useText();
  const { format } = useServer();
  const { state, amount, payout } = bet;
  return (
    <Card className={cn('flex w-full min-w-0 items-center gap-4 p-4', state === 'won' && 'border-mint')}>
      <span className="min-w-0 flex-1">
        <b className="block truncate font-semibold">{bet.match}</b>
        <span className="block truncate text-small text-text-muted">
          {t('Coin_BetOn', t.count('Coins', amount), bet.team)}
          {bet.pays !== null && ` · ×${format.number(bet.pays, 2)}`}
        </span>
        <span className="block truncate text-small text-text-subtle">{format.moment(bet.beginsAt ?? bet.at)}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <Badge tone={tones[state]}>{t(`Coin_Bet_${state}`)}</Badge>
        {payout !== null && (
          <span className="text-small text-text-muted tabular-nums">
            {state === 'open'
              ? t('Coin_BetWouldPay', format.number(payout))
              : format.signed(state === 'refunded' ? 0 : payout - amount)}
          </span>
        )}
      </span>
    </Card>
  );
}
