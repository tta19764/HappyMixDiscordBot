import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { Lineup, LineupMap } from '@/api/generated';
import { clock, labelOn } from '@/features/lineups/shapes';
import { kindLooks } from '@/features/names';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Icon, Rows, Txt } from '../../ui';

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
  const colors = useColors();
  const timed = lineups.some(({ startsAt }) => startsAt !== null);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Txt size="small" bold style={{ flex: 1 }}>
          {t('Ln_InVideo', lineups.length)}
        </Txt>
        {action}
      </View>
      {hint && (
        <Txt size="small" tone="muted">
          {hint}
        </Txt>
      )}
      <Rows>
        {lineups.map((lineup) => {
          const pressed = press?.(lineup);
          return (
            <Pressable
              key={[lineup.map, lineup.side, lineup.kind, lineup.landing, lineup.throwFrom].join()}
              accessibilityRole={pressed ? 'button' : undefined}
              accessibilityState={{ selected: lineup === current }}
              disabled={!pressed}
              onPress={pressed}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 48,
                padding: 10,
                borderRadius: 8,
                backgroundColor: lineup === current ? colors.surface2 : undefined,
              }}
            >
              {(timed || press) && (
                <View style={{ width: 58, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {pressed && <Icon name="play" size={14} color={colors.text} />}
                  <Txt size="small" bold tone={lineup.startsAt === null ? 'subtle' : undefined}>
                    {lineup.startsAt === null ? '–' : clock(lineup.startsAt)}
                  </Txt>
                </View>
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
            </Pressable>
          );
        })}
      </Rows>
    </View>
  );
}
