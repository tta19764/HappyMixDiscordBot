import type { ReactNode } from 'react';
import type { Lineup, LineupMap } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { kindLooks } from '../names';
import { clock, labelOn } from './shapes';

export type InVideo = Pick<Lineup, 'map' | 'side' | 'kind' | 'landing' | 'throwFrom' | 'startsAt'>;

/** Everything one video shows. */
export function InVideoList<Item extends InVideo>({
  maps,
  lineups,
  action,
  hint,
  current,
  press,
}: {
  maps: LineupMap[];
  lineups: Item[];
  /** Stands beside the title. */
  action?: ReactNode;
  hint?: string | undefined;
  /** The one the video shows now. */
  current?: Item | undefined;
  /** What pressing one does, if anything. */
  press?: (lineup: Item) => (() => void) | undefined;
}) {
  const t = useText();
  const timed = lineups.some(({ startsAt }) => startsAt !== null);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p className="text-small font-medium">{t('Ln_InVideo', lineups.length)}</p>
        {action}
      </div>
      {hint && <p className="mb-2 text-small text-text-muted">{hint}</p>}
      <ul className="divide-y divide-border rounded-control border border-border">
        {lineups.map((lineup) => {
          const pressed = press?.(lineup);
          const row = (
            <>
              {(timed || press) && (
                <span
                  className={cn(
                    'flex w-13 shrink-0 items-center gap-1 font-semibold tabular-nums',
                    lineup.startsAt === null && 'text-text-subtle',
                  )}
                >
                  {pressed && <Icon name="play" className="size-3.5" />}
                  {lineup.startsAt === null ? '–' : clock(lineup.startsAt)}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{labelOn(maps, lineup.map, lineup.landing)}</span>
                {lineup.throwFrom && (
                  <span className="block truncate text-text-muted">
                    {t('Ln_FromSpot', labelOn(maps, lineup.map, lineup.throwFrom))}
                  </span>
                )}
              </span>
              {lineup.kind && <Badge tone={kindLooks[lineup.kind][1]}>{t(kindLooks[lineup.kind][0])}</Badge>}
              <Badge>{lineup.side?.toUpperCase()}</Badge>
            </>
          );
          const look = 'flex w-full items-center gap-2 px-3 py-2 text-left text-small';
          return (
            <li key={[lineup.map, lineup.side, lineup.kind, lineup.landing, lineup.throwFrom].join()}>
              {pressed ? (
                <button
                  type="button"
                  aria-current={lineup === current || undefined}
                  onClick={pressed}
                  className={cn(
                    look,
                    'min-h-11 transition-colors duration-120 hover:bg-hover aria-current:bg-hover aria-current:inset-ring-1 aria-current:inset-ring-brand',
                  )}
                >
                  {row}
                </button>
              ) : (
                <div className={look}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
