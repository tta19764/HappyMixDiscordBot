import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { DayOfWeek } from '@/api/generated';
import { dayEnd } from '@/plan/spans';
import { weekdays } from './format';
import { useServer, useText } from './server';
import { useColors } from './theme';
import { Icon, Input, Picture, Sheet, Stepper, Txt } from './ui';

/** One of several big answers, with whatever belongs in it. */
export function Choice({
  label,
  hint,
  selected,
  disabled,
  before,
  after,
  onPress,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  disabled?: boolean;
  before?: ReactNode;
  after?: ReactNode;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: selected ? colors.mint : colors.border,
        backgroundColor: selected ? colors.mintTint : 'transparent',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {before}
      <View style={{ flex: 1 }}>
        <Txt bold={selected}>{label}</Txt>
        {hint && (
          <Txt size="small" tone="subtle">
            {hint}
          </Txt>
        )}
      </View>
      {after}
      {selected && <Icon name="check" size={18} color={colors.mint} />}
    </Pressable>
  );
}

/** One of many: a button with the chosen one, and a panel with all of them. Goes into a row, two next to each other. */
export function Select<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  /** Options of one group come one after another, under its name. */
  options: { value: V; label: string; hint?: string; before?: ReactNode; group?: string }[];
  onChange: (value: V) => void;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === value);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${chosen?.label ?? ''}`}
        onPress={() => setOpen(true)}
        style={{
          flexGrow: 1,
          flexBasis: '45%',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 46,
          paddingHorizontal: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.borderStrong,
        }}
      >
        <Txt size="small" lines={1} style={{ flex: 1 }}>
          {chosen?.label ?? label}
        </Txt>
        <Icon name="chevron" size={16} color={colors.subtle} />
      </Pressable>
      <Sheet open={open} close={() => setOpen(false)} title={label}>
        {options.map((option, index) => (
          <Fragment key={option.value}>
            {option.group && option.group !== options[index - 1]?.group && (
              <Txt size="small" tone="subtle" bold style={{ marginTop: 6 }}>
                {option.group}
              </Txt>
            )}
            <Choice
              label={option.label}
              hint={option.hint}
              before={option.before}
              selected={option.value === value}
              onPress={() => {
                setOpen(false);
                onChange(option.value);
              }}
            />
          </Fragment>
        ))}
      </Sheet>
    </>
  );
}

const shownAtOnce = 12;

/** Members to choose from, the chosen first; the search finds those who don't fit. */
export function PeoplePicker({
  value,
  onChange,
  max,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max: number;
}) {
  const t = useText();
  const { session, queries } = useServer();
  const { data: people } = useQuery(queries.people);
  const [text, setText] = useState('');
  const search = text.trim().toLocaleLowerCase();
  const others = [...(people?.values() ?? [])]
    .filter((one) => one.id !== session.userId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const found = others.filter((one) => !value.includes(one.id) && one.name.toLocaleLowerCase().includes(search));
  const shown = [...others.filter((one) => value.includes(one.id)), ...found.slice(0, shownAtOnce)];
  return (
    <View style={{ gap: 8 }}>
      {others.length > shownAtOnce && <Input label={t('Plan_FindPeople')} value={text} onChangeText={setText} />}
      {shown.map((one) => {
        const chosen = value.includes(one.id);
        return (
          <Choice
            key={one.id}
            label={one.name}
            selected={chosen}
            disabled={!chosen && value.length >= max}
            before={<Picture id={one.id} name={one.name} url={one.avatarUrl} />}
            onPress={() => onChange(chosen ? value.filter((id) => id !== one.id) : [...value, one.id])}
          />
        );
      })}
      {people && search && found.length === 0 && <Txt tone="muted">{t('Search_None')}</Txt>}
      {found.length > shownAtOnce && (
        <Txt size="small" tone="subtle">
          {`+${found.length - shownAtOnce}`}
        </Txt>
      )}
    </View>
  );
}

/** Seven switches, Monday first. */
export function WeekdayPicker({
  value,
  onChange,
  without,
}: {
  value: DayOfWeek[];
  onChange: (days: DayOfWeek[]) => void;
  without?: DayOfWeek;
}) {
  const colors = useColors();
  const { format } = useServer();
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {weekdays.map((day) => {
        const on = value.includes(day);
        const off = day === without;
        return (
          <Pressable
            key={day}
            accessibilityRole="button"
            accessibilityLabel={format.weekdayName(day)}
            accessibilityState={{ selected: on, disabled: off }}
            disabled={off}
            onPress={() => onChange(on ? value.filter((item) => item !== day) : [...value, day])}
            style={{
              flex: 1,
              minHeight: 46,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              borderWidth: 1,
              borderColor: on ? colors.mint : colors.border,
              backgroundColor: on ? colors.mintTint : 'transparent',
              opacity: off ? 0.35 : 1,
            }}
          >
            <Txt size="small" tone={on ? 'mint' : 'muted'} bold={on}>
              {format.weekdayName(day, true)}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const step = 30;

/** A time of day in half hours. */
export function TimeStepper({
  label,
  value,
  least = 0,
  most = dayEnd,
  onChange,
}: {
  label: string;
  value: number;
  least?: number;
  most?: number;
  onChange: (value: number) => void;
}) {
  const { format } = useServer();
  return (
    <Stepper
      label={label}
      shown={format.minutes(value)}
      less={value - step >= least ? () => onChange(value - step) : undefined}
      more={value + step <= most ? () => onChange(value + step) : undefined}
    />
  );
}

/** The hours of a day with how many are free in each; pressing one picks when it starts. */
export function HourPicker({
  counts,
  total,
  from,
  to,
  onPick,
}: {
  counts: number[];
  total: number;
  from: number;
  /** Past the end of the day when it ends on the next one. */
  to: number;
  onPick: (hour: number) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {counts.map((free, hour) => {
        const inside = hour * 60 + 60 > from && hour * 60 < to;
        const time = format.minutes(hour * 60);
        return (
          <Pressable
            key={time}
            accessibilityRole="button"
            accessibilityLabel={total > 0 ? t('New_FreeAt', time, free, total) : time}
            accessibilityState={{ selected: inside }}
            onPress={() => onPick(hour)}
            style={{
              width: '15.4%',
              flexGrow: 1,
              minHeight: 46,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              borderWidth: 2,
              borderColor: inside ? colors.mint : 'transparent',
              backgroundColor: free > 0 ? colors.mintTint : colors.surface2,
            }}
          >
            <Txt size="small" bold={inside}>
              {String(hour).padStart(2, '0')}
            </Txt>
            {total > 0 && (
              <Txt size="caption" tone={free > 0 ? 'mint' : 'subtle'}>
                {free}
              </Txt>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
