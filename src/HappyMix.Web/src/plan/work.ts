import type { DayOfWeek, VoiceWork } from '@/api/generated';
import { weekdays } from '@/lib/format';
import { toMinutes } from './spans';

export interface WorkGroup {
  start: string;
  end: string;
  days: DayOfWeek[];
  /** A day can hold the same hours twice from before that was prevented. */
  ids: Partial<Record<DayOfWeek, string[]>>;
}

/** Work hours with the same times as one entry, earliest first. */
export function groupWork(hours: VoiceWork[]) {
  const groups = new Map<string, WorkGroup>();
  for (const { id, day, start, end } of hours) {
    const key = `${start}-${end}`;
    const group = groups.get(key) ?? { start, end, days: [], ids: {} };
    group.ids[day] = [...(group.ids[day] ?? []), id];
    group.days = weekdays.filter((item) => group.ids[item]);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** Hours that end at or before their start go on past midnight. */
const last = (from: number, to: number) => (to > from ? to : to + 1440);

/** Days whose work hours already include the whole time. */
export const coveredDays = (hours: VoiceWork[], from: number, to: number) =>
  weekdays.filter((day) =>
    hours.some((range) => {
      const [first, end] = [toMinutes(range.start), toMinutes(range.end)];
      return range.day === day && first <= from && last(first, end) >= last(from, to);
    }),
  );
