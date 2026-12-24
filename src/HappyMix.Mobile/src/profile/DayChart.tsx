import { useState } from 'react';
import { type GestureResponderEvent, View } from 'react-native';
import { scale } from '@/admin/active';
import type { ActivityDay } from '@/api/generated';
import { noon } from '../format';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Section, Txt } from '../ui';

const height = 140;

/** A bar for each day; the part on top is grey. The line above says what the day under the finger had. */
export function DayChart({
  title,
  days,
  value,
  split,
  show,
  units,
  color,
}: {
  title: string;
  days: ActivityDay[];
  value: (day: ActivityDay) => number;
  split?: { of: (day: ActivityDay) => number; names: [string, string] };
  show: (value: number) => string;
  units: 'time' | 'count';
  color: string;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [width, setWidth] = useState(0);
  const [chosen, setChosen] = useState<number>();
  const part = split?.of ?? (() => 0);
  const { step, lines } = scale(Math.max(0, ...days.map(value)), units);
  const top = step * lines;
  const total = days.reduce((sum, day) => sum + value(day), 0);
  const day = chosen === undefined ? undefined : days[chosen];
  const [first, last] = [days[0], days.at(-1)];
  const choose = ({ nativeEvent }: GestureResponderEvent) => {
    if (width > 0)
      setChosen(Math.min(days.length - 1, Math.max(0, Math.floor((nativeEvent.locationX / width) * days.length))));
  };
  const text = day
    ? `${format.shortDate(noon(day.day))}: ${show(value(day))}${part(day) > 0 ? ` (${split?.names[1].toLocaleLowerCase()}: ${show(part(day))})` : ''}`
    : t('Act_Total', show(total), show(total / Math.max(1, days.length)));
  return (
    <Section title={title}>
      <Txt size="small" tone="muted">
        {text}
      </Txt>
      <View>
        <Txt size="caption" tone="subtle">
          {show(top)}
        </Txt>
        <View
          accessible
          accessibilityLabel={`${title}. ${text}`}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={choose}
          onResponderMove={choose}
          style={{ height, borderBottomWidth: 1, borderColor: colors.borderStrong }}
        >
          {/* Nothing inside takes the touch, so its place is always counted from the chart's own side. */}
          <View pointerEvents="none" style={{ flex: 1 }}>
            {Array.from({ length: lines }, (_, line) => line).map((line) => (
              <View
                key={line}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: (line / lines) * height,
                  height: 1,
                  backgroundColor: colors.border,
                }}
              />
            ))}
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end' }}>
              {days.map((item, index) => {
                const all = value(item);
                return (
                  <View
                    key={item.day}
                    style={{
                      flex: 1,
                      marginHorizontal: days.length > 40 ? 0.5 : 1,
                      height: all > 0 ? Math.max(2, (all / top) * height) : 0,
                      borderTopLeftRadius: 2,
                      borderTopRightRadius: 2,
                      overflow: 'hidden',
                      backgroundColor: color,
                      opacity: chosen === undefined || chosen === index ? 1 : 0.5,
                    }}
                  >
                    {all > 0 && (
                      <View style={{ height: `${(part(item) / all) * 100}%`, backgroundColor: colors.borderStrong }} />
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        </View>
        {first && last && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4 }}>
            {[first, last].map((item) => (
              <Txt key={item.day} size="caption" tone="subtle">
                {format.dayShortMonth(noon(item.day))}
              </Txt>
            ))}
          </View>
        )}
      </View>
      {split && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {[color, colors.borderStrong].map((swatch, index) => (
            <View key={swatch} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: swatch }} />
              <Txt size="small" tone="muted">
                {split.names[index]}
              </Txt>
            </View>
          ))}
        </View>
      )}
    </Section>
  );
}
