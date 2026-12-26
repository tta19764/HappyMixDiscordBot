import { expect, test } from 'vitest';
import type { CalendarRelease, CalendarView } from '@/api/generated';
import type { Text } from '@/lib/textKey';
import { addMonths, dotsOf, entriesIn, entriesOn, foldReleases, weeksOf } from './parts';
import { inLanguage, whatOf } from './releases';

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

const release = (id: string, date: string, more: Partial<CalendarRelease> = {}) =>
  ({ id, date, at: null, season: null, first: null, last: null, lists: [], ...more }) as unknown as CalendarRelease;

test('what comes out is after the server’s own things of the day', () => {
  const releases = [release('one', '2026-12-25'), release('two', '2026-12-26')];
  expect(entriesOn(view, '2026-12-25', releases).map(({ type }) => type)).toEqual([
    'birthday',
    'celebration',
    'vacation',
    'release',
  ]);
  expect(entriesIn(view, '2026-12', releases).map(({ key }) => key)).toEqual([
    'a',
    'b',
    'birthday-1',
    'Christmas-2026-12-25',
    'one',
    'two',
  ]);
  // Turned off, nothing of it is left.
  expect(entriesOn(view, '2026-12-26').map(({ type }) => type)).toEqual(['vacation']);
});

test('a day with many releases stays short in the list and on the phone', () => {
  const many = Array.from({ length: 7 }, (_, index) => release(`r${index}`, '2026-12-25'));
  const rows = foldReleases(entriesIn(view, '2026-12', [...many, release('next', '2026-12-26')]));
  expect(rows.slice(4).map(({ type, key }) => [type, key])).toEqual([
    ['release', 'r0'],
    ['release', 'r1'],
    ['release', 'r2'],
    ['more', 'more-2026-12-25'],
    ['release', 'next'],
  ]);
  expect(rows.find(({ type }) => type === 'more')).toMatchObject({ count: 4 });
  const dots = dotsOf(entriesOn(view, '2026-12-25', many)).map(({ type }) => type);
  expect(dots).toEqual(['birthday', 'celebration', 'vacation', 'release']);
});

test('a release says which episodes, or what starts', () => {
  const t: Text = (key, ...values) => [key, ...values].join(' ');
  const say = (more: Partial<CalendarRelease>) => whatOf(t, release('', '', more));
  expect(say({})).toBe('Calendar_Premiere');
  expect(say({ season: 3 })).toBe('Calendar_SeasonStarts 3');
  expect(say({ first: 5, last: 5 })).toBe('Calendar_Episode 5');
  expect(say({ first: 5, last: 6 })).toBe('Calendar_Episodes 5 6');
  expect(say({ season: 2, first: 1, last: 1 })).toBe('Calendar_SeasonEpisode 2 1');
  expect(say({ season: 2, first: 1, last: 8 })).toBe('Calendar_SeasonEpisodes 2 1 8');
});

test('an anime has its title in the viewer’s language, when there is one', () => {
  const one = release('1', '2027-01-10', { title: 'Blue Box', titleUk: 'Блакитна скринька', titleRu: null });
  const say = (language: string) => inLanguage([one], language)[0]?.title;
  expect([say('uk'), say('ru'), say('en')]).toEqual(['Блакитна скринька', 'Blue Box', 'Blue Box']);
});
