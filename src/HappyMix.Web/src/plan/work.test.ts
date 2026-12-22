import { expect, test } from 'vitest';
import type { DayOfWeek } from '@/api/generated';
import { coveredDays, groupWork } from './work';

const work = (id: string, day: DayOfWeek, start: string, end: string) => ({ id, day, start, end });

test('the same hours of several days are one entry, also when saved twice', () => {
  const groups = groupWork([
    work('1', 'tuesday', '09:00', '18:00'),
    work('2', 'monday', '09:00', '18:00'),
    work('3', 'monday', '09:00', '18:00'),
    work('4', 'monday', '07:00', '08:00'),
  ]);
  expect(groups.map(({ start, days }) => [start, days])).toEqual([
    ['07:00', ['monday']],
    ['09:00', ['monday', 'tuesday']],
  ]);
  expect(groups[1]?.ids.monday).toEqual(['2', '3']);
});

test('a day is covered only when one range includes the whole time', () => {
  const hours = [work('1', 'monday', '09:00', '18:00'), work('2', 'friday', '22:00', '02:00')];
  expect(coveredDays(hours, 600, 720)).toEqual(['monday']);
  expect(coveredDays(hours, 540, 1140)).toEqual([]);
  expect(coveredDays(hours, 1380, 60)).toEqual(['friday']);
  expect(coveredDays(hours, 60, 120)).toEqual([]);
});
