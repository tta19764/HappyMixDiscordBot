import { expect, test } from 'vitest';
import type { AnimeCard } from '@/api/generated';
import {
  choose,
  coming,
  episodesOf,
  firstOf,
  inOrder,
  otherYear,
  premiere,
  premieres,
  times,
  viewerZone,
  week,
} from './season';

const card = (id: string, change: Partial<AnimeCard> = {}): AnimeCard => ({
  id,
  title: `Title ${id}`,
  otherTitle: null,
  url: null,
  imageUrl: null,
  format: 'series',
  state: 'airing',
  out: 3,
  total: 12,
  minutes: 24,
  next: null,
  starts: null,
  genres: [],
  rating: null,
  ...change,
});

const dateIn = (timeZone: string) => (at: string | Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(at),
  );

test('an episode is on the day it airs where the viewer is', () => {
  const page = {
    titles: [card('1'), card('2')],
    episodes: [
      { animeId: '2', number: 4, at: '2026-12-27T15:00:00+00:00' },
      { animeId: '1', number: 3, at: '2026-12-26T16:30:00+00:00' },
      { animeId: 'gone', number: 1, at: '2026-12-26T16:30:00+00:00' },
      { animeId: '1', number: 4, at: '2027-01-02T16:30:00+00:00' },
    ],
  };
  const now = new Date('2026-12-26T17:00:00Z');
  const kyiv = week(page, dateIn('Europe/Kyiv'), now);
  expect(kyiv.map(({ day }) => day)).toEqual([
    '2026-12-26',
    '2026-12-27',
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
  ]);
  expect(kyiv.map(({ slots }) => slots.map(({ title, aired }) => [title.id, aired]))).toEqual([
    [['1', true]],
    [['2', false]],
    [],
    [],
    [],
    [],
    [],
  ]);
  // It is the 27th in Tokyo already, and the second episode airs after midnight.
  const tokyo = week(page, dateIn('Asia/Tokyo'), now);
  expect(tokyo[0]?.slots.map(({ title }) => title.id)).toEqual(['1']);
  expect(tokyo[1]?.slots.map(({ title }) => title.id)).toEqual(['2']);
});

test('a premiere is as exact as it is known', () => {
  const dateOf = dateIn('Europe/Kyiv');
  const starts = { year: 2027, month: 1, day: 10 };
  // Midnight in Tokyo is the evening before in Kyiv.
  expect(premiere(card('1', { next: { number: 1, at: '2027-01-09T15:00:00Z' }, starts }), dateOf)).toEqual({
    at: '2027-01-09T15:00:00Z',
    day: '2027-01-09',
    month: '2027-01',
    year: 2027,
  });
  expect(premiere(card('1', { starts }), dateOf)).toEqual({ day: '2027-01-10', month: '2027-01', year: 2027 });
  expect(premiere(card('1', { starts: { ...starts, day: null } }), dateOf)).toEqual({ month: '2027-01', year: 2027 });
  expect(premiere(card('1', { starts: { year: 2027, month: null, day: null } }), dateOf)).toEqual({ year: 2027 });
  expect(premiere(card('1'), dateOf)).toEqual({});
});

test('the next season goes by date, and what has none stands last', () => {
  const coming = (id: string, month: number | null, day: number | null) =>
    card(id, { state: 'coming', starts: month === null ? null : { year: 2027, month, day } });
  const groups = premieres(
    [
      coming('none', null, null),
      coming('march', 3, 1),
      coming('month', 1, null),
      coming('late', 1, 20),
      coming('early', 1, 5),
      card('out', { starts: { year: 2026, month: 12, day: 5 } }),
    ],
    dateIn('UTC'),
  );
  expect(groups.map(({ key, items }) => [key, items.map(({ title }) => title.id)])).toEqual([
    ['started', ['out']],
    ['2027-01', ['early', 'late', 'month']],
    ['2027-03', ['march']],
    ['unknown', ['none']],
  ]);
});

test('titles are chosen by state, kind, words and lists', () => {
  const titles = [
    card('1', { otherTitle: 'Kusuriya' }),
    card('2', { state: 'finished', format: 'film' }),
    card('3', { state: 'paused' }),
  ];
  const all = { view: 'all', format: 'all', text: '' } as const;
  const ids = (...args: Parameters<typeof choose>) => choose(...args).map(({ id }) => id);
  expect(ids(titles, all)).toEqual(['1', '2', '3']);
  expect(ids(titles, { ...all, view: 'airing' })).toEqual(['1', '3']);
  expect(ids(titles, { ...all, view: 'finished' })).toEqual(['2']);
  expect(ids(titles, { ...all, format: 'film' })).toEqual(['2']);
  expect(ids(titles, { ...all, text: ' kusuri ' })).toEqual(['1']);
  const lists = [{ groupId: 'a', name: null, canAdd: true, titles: ['3'] }];
  expect(ids(titles, { ...all, view: 'mine' }, lists)).toEqual(['3']);
  expect(ids(titles, { ...all, view: 'mine' })).toEqual([]);
});

test('what a title lacks puts it last', () => {
  const titles = [
    card('b', { rating: 7 }),
    card('a', { next: { number: 2, at: '2026-12-28T10:00:00Z' } }),
    card('c', { rating: 9, next: { number: 2, at: '2026-12-27T10:00:00Z' } }),
  ];
  const ids = (order: Parameters<typeof inOrder>[1]) => inOrder(titles, order).map(({ id }) => id);
  expect(ids('popular')).toEqual(['b', 'a', 'c']);
  expect(ids('soon')).toEqual(['c', 'a', 'b']);
  expect(ids('rating')).toEqual(['c', 'b', 'a']);
  expect(ids('name')).toEqual(['a', 'b', 'c']);
});

test('unknown numbers of episodes are told apart', () => {
  expect(episodesOf(card('1'))).toBe('outOfTotal');
  expect(episodesOf(card('1', { total: null }))).toBe('out');
  expect(episodesOf(card('1', { out: null }))).toBe('outUnknown');
  expect(episodesOf(card('1', { out: null, total: null }))).toBe('unknown');
  expect(episodesOf(card('1', { state: 'coming', out: 0 }))).toBe('total');
  expect(episodesOf(card('1', { state: 'coming', out: 0, total: null }))).toBe('noTotal');
});

test('the viewer has a time zone', () => expect(viewerZone('Europe/Kyiv')).toMatch(/\w/));

test('all that is announced goes by date, year or popularity, a part at a time', () => {
  const soon = (id: string, year: number | null, month: number | null = null, day: number | null = null) =>
    card(id, { state: 'coming', out: 0, starts: year === null ? null : { year, month, day } });
  const titles = [
    soon('none', null),
    soon('year', 2027),
    soon('later', 2028, 1, 5),
    soon('december', 2027, 12),
    soon('none too', null),
    soon('march', 2027, 3, 9),
  ];
  const dateOf = dateIn('UTC');
  const all = { time: 'all', order: 'date' } as const;
  const ids = (groups: ReturnType<typeof coming>) =>
    groups.map(({ key, items }) => [key, items.map(({ title }) => title.id)]);
  expect(times(titles, dateOf)).toEqual(['2027', '2028', 'unknown']);
  // A year without a month comes after that year's months, and before the next year.
  const groups = coming(titles, all, dateOf);
  expect(ids(groups)).toEqual([
    ['2027-03', ['march']],
    ['2027-12', ['december']],
    ['2027', ['year']],
    ['2028-01', ['later']],
    ['unknown', ['none', 'none too']],
  ]);
  expect(ids(coming(titles, { ...all, time: '2028' }, dateOf))).toEqual([['2028-01', ['later']]]);
  expect(ids(coming(titles, { time: 'unknown', order: 'popular' }, dateOf))).toEqual([['', ['none', 'none too']]]);
  expect(coming([], { ...all, order: 'name' }, dateOf)).toEqual([]);
  expect(firstOf(groups, 5).map(({ key, items, count }) => [key, items.length, count])).toEqual([
    ['2027-03', 1, 1],
    ['2027-12', 1, 1],
    ['2027', 1, 1],
    ['2028-01', 1, 1],
    ['unknown', 1, 2],
  ]);
  expect(firstOf(groups, 2)).toHaveLength(2);
});

test('a date of another year has its year', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  expect(otherYear({ year: 2027 }, now)).toBe(' 2027');
  expect(otherYear({ year: 2026 }, now)).toBe('');
  expect(otherYear({}, now)).toBe('');
});
