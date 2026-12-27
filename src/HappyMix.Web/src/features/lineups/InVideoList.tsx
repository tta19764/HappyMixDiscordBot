import type { Lineup, LineupMap } from '@/api/generated';
import { Badge } from '@/components/ui';
import { useText } from '@/lib/useText';
import { kindLooks } from '../names';
import { labelOn } from './shapes';

export type InVideo = Pick<Lineup, 'map' | 'side' | 'kind' | 'landing' | 'throwFrom'>;

/** Everything one video shows. */
export function InVideoList({ maps, lineups }: { maps: LineupMap[]; lineups: InVideo[] }) {
  const t = useText();
  return (
    <div>
      <p className="mb-1.5 text-small font-medium">{t('Ln_InVideo', lineups.length)}</p>
      <ul className="divide-y divide-border rounded-control border border-border">
        {lineups.map((lineup) => (
          <li
            key={[lineup.map, lineup.side, lineup.kind, lineup.landing, lineup.throwFrom].join()}
            className="flex items-center gap-2 px-3 py-2 text-small"
          >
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
          </li>
        ))}
      </ul>
    </div>
  );
}
