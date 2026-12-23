import { expect, test } from 'vitest';
import type { CalendarView } from '@/api/generated';
import { addMonths, entriesIn, entriesOn, weeksOf } from './parts';

test('months go over New Year', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2027-01', -1)).toBe('2026-12');
});

test('a month is shown in whole weeks from Monday', () => {
  const december = weeksOf('2026-12');
  expect(december[0]?.[0]).toBe('2026-11-30');
  expect(december.at(-1)?.at(-1)).toBe('2027-01-03');
  // It starts on Monday and has exactly four weeks.
  expect(weeksOf('2027-02')).toHaveLength(4);
});

const view = {
  today: '2026-12-23',
  celebrations: [{ id: 'Christmas', kind: 'ukrainian', date: '2026-12-25' }],
  birthdays: [{ userId: '1', date: '2026-12-25' }],
  vacations: [
    { id: 'a', userId: '2', from: '2026-11-20', to: '2026-12-02', note: null },
    { id: 'b', userId: '3', from: '2026-12-24', to: '2027-01-04', note: null },
    { id: 'c', userId: '4', from: '2027-01-01', to: '2027-01-04', note: null },
  ],
} as unknown as CalendarView;

test('a vacation is on each of its days', () => {
  expect(entriesOn(view, '2026-12-02').map(({ key }) => key)).toEqual(['a']);
  expect(entriesOn(view, '2026-12-03')).toEqual([]);
  expect(entriesOn(view, '2026-12-25').map(({ type }) => type)).toEqual(['birthday', 'celebration', 'vacation']);
});

test('the list of a month has a vacation once and nothing of other months', () => {
  expect(entriesIn(view, '2026-12').map(({ key, date }) => [key, date])).toEqual([
    ['a', '2026-12-01'],
    ['b', '2026-12-24'],
    ['birthday-1', '2026-12-25'],
    ['Christmas-2026-12-25', '2026-12-25'],
  ]);
});
