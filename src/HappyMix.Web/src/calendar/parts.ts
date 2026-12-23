import type { CalendarView, CelebrationCard, CelebrationKind, VacationCard } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { Tone } from '@/components/ui';
import { addDays, noon } from '@/lib/format';
import type { TextKey } from '@/lib/i18n';
import type { T } from '@/lib/useText';

export const calendarParts = [['calendar']];

/** The month before or after: 2026-12 and 1 make 2027-01. */
export const addMonths = (month: string, count: number) => {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
};

/** The whole weeks a month touches, from Monday to Sunday. */
export function weeksOf(month: string): string[][] {
  const first = `${month}-01`;
  let monday = addDays(first, -((noon(first).getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  while (monday.slice(0, 7) <= month) {
    const start = monday;
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(start, index)));
    monday = addDays(monday, 7);
  }
  return weeks;
}

export type Entry =
  | { type: 'celebration'; key: string; date: string; celebration: CelebrationCard }
  | { type: 'birthday'; key: string; date: string; userId: string }
  | { type: 'vacation'; key: string; date: string; vacation: VacationCard };

const celebrations = (view: CalendarView): Entry[] =>
  view.celebrations.map((celebration) => ({
    type: 'celebration',
    key: `${celebration.id}-${celebration.date}`,
    date: celebration.date,
    celebration,
  }));

const birthdays = (view: CalendarView): Entry[] =>
  view.birthdays.map(({ userId, date }) => ({ type: 'birthday', key: `birthday-${userId}`, date, userId }));

const vacations = (view: CalendarView, date: (vacation: VacationCard) => string): Entry[] =>
  view.vacations.map((vacation) => ({ type: 'vacation', key: vacation.id, date: date(vacation), vacation }));

/** What a day has: birthdays first, then celebrations, then who is on vacation. */
export const entriesOn = (view: CalendarView, day: string): Entry[] => [
  ...[...birthdays(view), ...celebrations(view)].filter(({ date }) => date === day),
  ...vacations(view, () => day).filter(
    (entry) => entry.type === 'vacation' && entry.vacation.from <= day && entry.vacation.to >= day,
  ),
];

/** Everything in a month in order; a vacation once, on its first day there. */
export const entriesIn = (view: CalendarView, month: string): Entry[] =>
  [
    ...birthdays(view),
    ...celebrations(view),
    ...vacations(view, ({ from }) => (from < `${month}-01` ? `${month}-01` : from)).filter(
      (entry) => entry.type === 'vacation' && entry.vacation.to >= `${month}-01`,
    ),
  ]
    .filter(({ date }) => date.startsWith(month))
    .toSorted((a, b) => a.date.localeCompare(b.date));

/** HappyMix's own celebrations have texts; added ones have what was typed. */
export const nameOf = (t: T, { id, name }: CelebrationCard) => name ?? t(`Day_${id}` as TextKey);
export const aboutOf = (t: T, { id, name, about }: CelebrationCard) =>
  name === null ? t(`DayAbout_${id}` as TextKey) : about;

export const kindTexts: Record<CelebrationKind, TextKey> = {
  ukrainian: 'Calendar_KindUkrainian',
  international: 'Calendar_KindInternational',
  own: 'Calendar_KindOwn',
};

export const kindTones: Record<CelebrationKind, Tone> = { ukrainian: 'warn', international: 'info', own: 'good' };

export const kindIcons: Record<CelebrationKind, IconName> = {
  ukrainian: 'flag',
  international: 'globe',
  own: 'star',
};
