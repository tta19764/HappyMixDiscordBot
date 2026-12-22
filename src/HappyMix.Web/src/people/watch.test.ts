import { expect, test } from 'vitest';
import type { WatchTitle } from '@/api/generated';
import { alertTimes, daysIn } from './birthdays';
import { suggestions } from './watch';

const title = (name: string, status: WatchTitle['status'], externalId: string | null = null) =>
  ({ kind: 'series', title: name, status, source: externalId && 'tvmaze', externalId }) as WatchTitle;

test('groups suggest what is not on one’s own list, once each and what they watch now first', () => {
  const mine = [title('Dark', 'planned', '1'), title('typed by hand', 'planned')];
  const found = suggestions(mine, [
    { group: 'A', titles: [title('Dark (2017)', 'watching', '1'), title('Severance', 'planned', '2')] },
    {
      group: 'B',
      titles: [title('Typed by Hand ', 'watching'), title('Severance', 'watching', '2'), title('Arcane', 'planned')],
    },
  ]);
  expect(found.map((item) => [item.title.title, item.title.status, item.groups])).toEqual([
    ['Severance', 'watching', ['A', 'B']],
    ['Arcane', 'planned', ['B']],
  ]);
});

test('birthday times keep one’s own in order, and February has 29 days without a year', () => {
  expect(alertTimes([5, 7])).toEqual([0, 1, 3, 5, 7, 14, 30]);
  expect([daysIn(2), daysIn(2, 2023), daysIn(4)]).toEqual([29, 28, 30]);
});
