import type { CalendarView, CelebrationCard, VacationCard } from '@/api/generated';
import { addDays, noon } from '@/lib/dates';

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
    .sort((a, b) => a.date.localeCompare(b.date));

/** 29 February of every year needs a leap year to be picked in. */
export const pickedDate = ({ month, day, date, year }: CelebrationCard) =>
  !year && month === 2 && day === 29 ? '2028-02-29' : date;
