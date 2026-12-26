import type { ReactNode } from 'react';
import type { HomeYours, MemberCard, ProfileRanking } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { boardIcons } from '@/server/boards';
import { useScore } from '@/server/ranking';

/** The numbers that others may see: ranks only. */
export const ranksOf = ({ dota, cs2, lol }: MemberCard): HomeYours => ({
  coins: null,
  coinsToday: 0,
  items: null,
  itemsChange: null,
  currency: 'USD',
  dota,
  cs2,
  lol,
});

/** Places on the server's leaderboard, this week and for all time. A link to all of it goes inside. */
export function Places({ rankings, children }: { rankings: ProfileRanking[]; children?: ReactNode }) {
  const t = useText();
  const score = useScore();
  if (rankings.length === 0) return null;
  return (
    <Block title={t('Lb_Title')}>
      <table className={cn('-mt-2 w-full text-small', children && 'mb-3')}>
        <thead>
          <tr className="text-text-subtle">
            <td />
            <th scope="col" className="py-1.5 text-left font-normal">
              {t('Prof_Week')}
            </th>
            <th scope="col" className="py-1.5 text-left font-normal">
              {t('Act_Period_all')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {rankings.map(({ kind, week, allTime }) => (
            <tr key={kind}>
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                <span className="flex items-center gap-2">
                  <Icon name={boardIcons[kind]} className="size-4.5 shrink-0 text-text-subtle" />
                  {t(`Prof_Board_${kind}`)}
                </span>
              </th>
              {[week, allTime].map((place, index) => (
                <td key={index === 0 ? 'week' : 'all'} className="py-2 pr-1 align-top tabular-nums">
                  {place ? (
                    <>
                      <b className={cn('font-semibold', place.place === 1 && 'text-warn')}>#{place.place}</b>
                      <span className="block text-caption text-text-subtle">
                        {score(kind, place.score, place.matches)}
                      </span>
                    </>
                  ) : (
                    <span className="text-text-subtle">–</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {children}
    </Block>
  );
}
