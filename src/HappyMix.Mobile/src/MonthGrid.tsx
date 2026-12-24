import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { addMonths, weeksOf } from '@/calendar/days';
import { noon } from './format';
import { useServer, useText } from './server';
import { useColors } from './theme';
import { Card, Icon, IconButton, Txt } from './ui';

/** A month with its days to press. */
export function MonthGrid({
  month,
  onMonth,
  value,
  onPick,
  least,
  label,
  children,
}: {
  month: string;
  onMonth: (month: string) => void;
  value?: string;
  onPick: (date: string) => void;
  least?: string;
  label?: (date: string) => string;
  children?: (date: string) => ReactNode;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const today = format.dateOf(new Date());
  const weeks = weeksOf(month);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt bold style={{ flex: 1 }}>{`${format.month(`${month}-01`)} ${month.slice(0, 4)}`}</Txt>
        <IconButton icon="previous" label={t('Calendar_Previous')} onPress={() => onMonth(addMonths(month, -1))} />
        <IconButton icon="next" label={t('Calendar_Next')} onPress={() => onMonth(addMonths(month, 1))} />
      </View>
      <View style={{ flexDirection: 'row' }} importantForAccessibility="no-hide-descendants">
        {weeks[0]?.map((date) => (
          <Txt key={date} size="caption" tone="subtle" style={{ flex: 1, textAlign: 'center' }}>
            {format.shortWeekday(date)}
          </Txt>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} style={{ flexDirection: 'row' }}>
          {week.map((date) => {
            const off = least !== undefined && date < least;
            const chosen = date === value;
            const isToday = date === today;
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={label?.(date) ?? format.fullDay(noon(date))}
                accessibilityState={{ selected: chosen, disabled: off }}
                disabled={off}
                onPress={() => onPick(date)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  paddingVertical: 4,
                  alignItems: 'center',
                  gap: 4,
                  borderRadius: 8,
                  borderWidth: 2,
                  borderColor: chosen ? colors.mint : 'transparent',
                  opacity: off || !date.startsWith(month) ? 0.4 : 1,
                }}
              >
                <View
                  style={{
                    minWidth: 26,
                    height: 26,
                    borderRadius: 13,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isToday ? colors.brand : 'transparent',
                  }}
                >
                  <Txt size="small" tone={isToday ? 'brandInk' : 'text'}>
                    {Number(date.slice(8))}
                  </Txt>
                </View>
                {children?.(date)}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A date that opens a month to pick another one. */
export function DateField({
  label,
  value,
  least,
  onChange,
}: {
  label: string;
  value: string;
  least?: string;
  onChange: (date: string) => void;
}) {
  const colors = useColors();
  const { format } = useServer();
  const [month, setMonth] = useState<string>();
  return (
    <View style={{ gap: 6 }}>
      <Txt size="small" bold>
        {label}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? format.date(noon(value)) : '—'}`}
        accessibilityState={{ expanded: month !== undefined }}
        onPress={() => setMonth(month ? undefined : (value || least || format.dateOf(new Date())).slice(0, 7))}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 48,
          paddingHorizontal: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          backgroundColor: colors.bg,
        }}
      >
        <Txt style={{ flex: 1 }}>{value ? format.date(noon(value)) : '—'}</Txt>
        <Icon name="calendar" size={18} color={colors.subtle} />
      </Pressable>
      {month && (
        <Card style={{ padding: 8 }}>
          <MonthGrid
            month={month}
            onMonth={setMonth}
            value={value}
            least={least}
            onPick={(date) => {
              onChange(date);
              setMonth(undefined);
            }}
          />
        </Card>
      )}
    </View>
  );
}
