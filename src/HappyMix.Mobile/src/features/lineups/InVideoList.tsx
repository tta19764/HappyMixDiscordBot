import { View } from 'react-native';
import type { Lineup, LineupMap } from '@/api/generated';
import { clock, labelOn } from '@/features/lineups/shapes';
import { kindLooks } from '@/features/names';
import { useText } from '../../server';
import { Badge, Rows, Txt } from '../../ui';

export type InVideo = Pick<Lineup, 'map' | 'side' | 'kind' | 'landing' | 'throwFrom' | 'startsAt'>;

/** Everything one video shows. */
export function InVideoList({ maps, lineups }: { maps: LineupMap[]; lineups: InVideo[] }) {
  const t = useText();
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" bold>
        {t('Ln_InVideo', lineups.length)}
      </Txt>
      <Rows>
        {lineups.map((lineup) => (
          <View
            key={[lineup.map, lineup.side, lineup.kind, lineup.landing, lineup.throwFrom].join()}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 }}
          >
            {lineup.startsAt !== null && (
              <Txt size="small" bold>
                {clock(lineup.startsAt)}
              </Txt>
            )}
            <View style={{ flex: 1 }}>
              <Txt lines={1}>{labelOn(maps, lineup.map, lineup.landing)}</Txt>
              {lineup.throwFrom && (
                <Txt size="small" tone="muted" lines={1}>
                  {t('Ln_FromSpot', labelOn(maps, lineup.map, lineup.throwFrom))}
                </Txt>
              )}
            </View>
            {lineup.kind && <Badge tone={kindLooks[lineup.kind][1]}>{t(kindLooks[lineup.kind][0])}</Badge>}
            <Badge>{lineup.side?.toUpperCase()}</Badge>
          </View>
        ))}
      </Rows>
    </View>
  );
}
