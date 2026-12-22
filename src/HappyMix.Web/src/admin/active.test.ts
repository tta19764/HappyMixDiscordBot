import { expect, test } from 'vitest';
import { type ActiveRow, everyDay, sorted } from './active';

test('days without activity are in the chart too', () => {
  const day = { day: '2026-12-20', voiceSeconds: 60, messages: 2, people: 1 };
  const days = everyDay([day], 3, new Date('2026-12-21T23:00:00Z'));
  expect(days.map((item) => [item.day, item.messages])).toEqual([
    ['2026-12-19', 0],
    ['2026-12-20', 2],
    ['2026-12-21', 0],
  ]);
});

test('lists are sorted by what was chosen, then by name', () => {
  const row = (name: string, voice: number, lastSeen: string | null): ActiveRow => ({
    id: name,
    name,
    voice,
    muted: 0,
    messages: 0,
    lastSeen,
    since: null,
  });
  const rows = [row('Bo', 5, null), row('Al', 5, '2026-12-01T00:00:00Z'), row('Cy', 9, null)];
  expect(sorted(rows, 'voice').map(({ name }) => name)).toEqual(['Cy', 'Al', 'Bo']);
  expect(sorted(rows, 'lastSeen').map(({ name }) => name)).toEqual(['Al', 'Bo', 'Cy']);
});
