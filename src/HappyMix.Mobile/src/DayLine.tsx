import { View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { axis } from '@/inventory/filter';
import { noon } from './format';
import { useServer } from './server';
import { useColors } from './theme';
import { Txt } from './ui';

const height = 140;

/** A value day by day, at least two. The scale starts near the lowest value, so the line shows changes, not sizes. */
export function DayLine({
  days,
  label,
  text,
}: {
  days: { day: string; value: number }[];
  label: string;
  text: (value: number) => string;
}) {
  const colors = useColors();
  const { format } = useServer();
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return null;
  const { from, to } = axis(days.map((item) => item.value));
  const line = days
    .map(
      (item, index) =>
        `${(index / Math.max(1, days.length - 1)) * 100},${100 - ((item.value - from) / (to - from)) * 100}`,
    )
    .join(' ');
  return (
    <View accessible accessibilityLabel={`${label}: ${text(first.value)} – ${text(last.value)}`} style={{ gap: 4 }}>
      <Txt size="caption" tone="subtle">
        {text(to)}
      </Txt>
      <View style={{ height, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border }}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
          <Polyline
            points={line}
            fill="none"
            stroke={colors.mint}
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </Svg>
      </View>
      <Txt size="caption" tone="subtle">
        {text(from)}
      </Txt>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {[first, last].map((item) => (
          <Txt key={item.day} size="caption" tone="subtle">
            {format.dayShortMonth(noon(item.day))}
          </Txt>
        ))}
      </View>
    </View>
  );
}
