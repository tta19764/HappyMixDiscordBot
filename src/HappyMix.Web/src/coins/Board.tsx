import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CoinPeriod, CoinPlace } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Bar, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { Empty, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

/** Who earned the most this week, or has the most. */
export function Board() {
  const t = useText();
  const { queries } = useServer();
  const [period, setPeriod] = useState<CoinPeriod>('week');
  return (
    <>
      <Segments
        label={t('Act_Period')}
        value={period}
        onChange={setPeriod}
        className="mb-4"
        options={[
          { value: 'week', label: t('Coin_BoardWeek') },
          { value: 'all', label: t('Coin_BoardAll') },
        ]}
      />
      <Loaded query={useQuery(queries.coinBoard(period))} skeleton="h-100">
        {(places) => (places.length === 0 ? <Empty title={t('Coin_BoardEmpty')} /> : <Places places={places} />)}
      </Loaded>
    </>
  );
}

function Places({ places }: { places: CoinPlace[] }) {
  const { session, person, format } = useServer();
  const most = places[0]?.coins ?? 1;
  return (
    <Card className="p-2 md:p-3">
      <ol>
        {places.map(({ userId, coins }, index) => {
          const { name, avatarUrl } = person(userId);
          return (
            <li key={userId}>
              <PersonButton
                id={userId}
                className={cn(
                  'flex min-h-13 w-full items-center gap-3 px-2 hover:bg-hover',
                  userId === session.userId && 'bg-surface-2',
                )}
              >
                <span
                  className={cn(
                    'w-7 shrink-0 text-center font-semibold tabular-nums',
                    index === 0 ? 'text-warn' : 'text-text-subtle',
                  )}
                >
                  {index + 1}
                </span>
                <Avatar id={userId} name={name} url={avatarUrl} className="size-9" />
                <PersonName id={userId} className="flex-1 font-medium md:max-w-60" />
                <span className="flex-1 max-md:hidden">
                  <Bar value={coins / most} />
                </span>
                <b className="min-w-16 text-right font-semibold tabular-nums">{format.number(coins)}</b>
              </PersonButton>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
