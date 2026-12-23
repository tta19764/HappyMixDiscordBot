import { useQuery } from '@tanstack/react-query';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Bar, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { Empty, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { useShareInventory } from './Overview';
import { useMoney } from './parts';

/** Members who share their value. */
export function BoardTab() {
  const t = useText();
  const { queries, session, server, person } = useServer();
  const board = useQuery(queries.inventoryBoard);
  const share = useShareInventory();
  const money = useMoney(board.data?.money.shown ?? 'usd');
  return (
    <Loaded query={board} skeleton="h-120">
      {({ people, shares }) => (
        <div className="space-y-4">
          {!shares && (
            <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <p className="min-w-0 flex-1 basis-72 text-text-muted">{t('Inv_BoardJoin')}</p>
              <Button busy={share.isPending} onClick={() => share.mutate(true)} className="max-md:w-full">
                {t('Inv_ShareMine')}
              </Button>
            </Card>
          )}
          {people.length === 0 ? (
            <Empty title={t('Inv_BoardEmpty')} />
          ) : (
            <ol className="space-y-2">
              {people.map(({ userId, total, cs2, dota2, week }, index) => {
                const { name, avatarUrl } = person(userId);
                const me = userId === session.userId;
                return (
                  <li key={userId}>
                    <AppLink
                      href={`/app/servers/${server.id}/${me ? '' : `people/${userId}/`}inventory`}
                      className={cn(
                        'icon-host flex items-center gap-3 rounded-card border border-border bg-surface p-3 transition-colors duration-120 hover:border-border-hover hover:bg-hover md:px-4',
                        me && 'border-border-strong',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-control text-small font-semibold tabular-nums',
                          index === 0 ? 'bg-warn-tint text-warn' : index < 3 ? 'bg-surface-2' : 'text-text-subtle',
                        )}
                      >
                        {index + 1}
                      </span>
                      <Avatar id={userId} name={name} url={avatarUrl} />
                      <span className="min-w-0 flex-1 space-y-1.5">
                        <span className="flex items-baseline gap-3">
                          <PersonName id={userId} className="flex-1 font-medium">
                            {me && <span className="text-text-subtle">({t('Plan_You')})</span>}
                          </PersonName>
                          <b className="font-semibold tabular-nums">{money.sum(total)}</b>
                        </span>
                        <Bar value={total / Math.max(1, people[0]?.total ?? 1)} tone={me ? 'info' : 'plain'} />
                        <span className="flex flex-wrap justify-between gap-x-3 text-small text-text-subtle">
                          <span>
                            CS2 {money.sum(cs2)} · Dota 2 {money.sum(dota2)}
                          </span>
                          {week !== null && (
                            <span className={cn(week > 0 && 'text-mint', week < 0 && 'text-danger')}>
                              {t('Inv_WeekChange', money.change(week))}
                            </span>
                          )}
                        </span>
                      </span>
                    </AppLink>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </Loaded>
  );
}
