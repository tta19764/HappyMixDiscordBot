import { View } from 'react-native';
import type { HourSpan } from '@/api/generated';
import { dayEnd } from '@/plan/spans';
import { type Colors, useColors } from './theme';

export const kindColor = (colors: Colors, kind: HourSpan['kind']) =>
  ({ free: colors.mint, maybe: colors.warn, doNotDisturb: colors.danger, voice: colors.slate })[kind];

/** Someone's hours on one day, from midnight to midnight. */
export function DayBar({ spans }: { spans: HourSpan[] }) {
  const colors = useColors();
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.surface2, overflow: 'hidden' }}>
      {spans.map((span) => (
        <View
          key={span.from}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${(span.from / dayEnd) * 100}%`,
            width: `${((span.to - span.from) / dayEnd) * 100}%`,
            backgroundColor: kindColor(colors, span.kind),
          }}
        />
      ))}
    </View>
  );
}
