import type { ActivityDay } from '@/api/generated';
import { addDays } from '@/lib/format';

/** Every day (UTC) up to today, also those without activity. */
export function everyDay(days: ActivityDay[], count: number, today = new Date()): ActivityDay[] {
  const last = today.toISOString().slice(0, 10);
  const known = new Map(days.map((day) => [day.day, day]));
  return Array.from({ length: count }, (_, index) => {
    const day = addDays(last, index - count + 1);
    return known.get(day) ?? { day, voiceSeconds: 0, messages: 0, people: 0 };
  });
}

const minutes = [1, 2, 5, 10, 20, 30].map((value) => value * 60);

/** Grid lines at even numbers: the smallest tidy step that needs at most four of them. Time is in seconds. */
export function scale(most: number, units: 'time' | 'count') {
  const short = units === 'time' ? minutes.find((step) => step * 4 >= most) : undefined;
  const unit = units === 'time' ? 3600 : 1;
  let step = short ?? unit;
  for (let power = unit; short === undefined && step * 4 < most; power *= 10)
    step = [1, 2, 5, 10].map((factor) => factor * power).find((next) => next * 4 >= most) ?? step;
  return { step, lines: Math.max(1, Math.ceil(most / step)) };
}

export interface ActiveRow {
  id: string;
  name: string;
  hint?: string;
  bot?: boolean;
  kind?: string;
  voice: number;
  muted: number;
  messages: number;
  lastSeen: string | null;
  since: string | null;
}

export const orders = ['voice', 'messages', 'lastSeen', 'name'] as const;
export type Order = (typeof orders)[number];

export const sorted = (rows: ActiveRow[], order: Order) =>
  rows.toSorted((one, other) => {
    const difference =
      order === 'name'
        ? 0
        : order === 'lastSeen'
          ? Date.parse(other.lastSeen ?? '1970-01-01') - Date.parse(one.lastSeen ?? '1970-01-01')
          : other[order] - one[order];
    return difference || one.name.localeCompare(other.name);
  });
