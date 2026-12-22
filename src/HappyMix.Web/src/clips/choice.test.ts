import { expect, test } from 'vitest';
import { clock, isNarrowed, periodOf, readChoice, startOf, viewOf } from './choice';

test('only what fits is read from the address, and days given backwards are turned around', () => {
  expect(
    readChoice({ game: 'dota-2', by: 123, from: '2026-12-05', to: '2026-12-01', oldest: 1, clip: 'aB_-1' }),
  ).toEqual({
    game: 'dota-2',
    by: '123',
    from: '2026-12-01',
    to: '2026-12-05',
    oldest: 1,
    clip: 'aB_-1',
  });
  expect(isNarrowed(readChoice({ game: 'a b', by: 'anna', from: 'soon', clip: '../x' }))).toBe(false);
  expect(readChoice({ clip: '../x' }).clip).toBeUndefined();
});

test('a period is known by its first day', () => {
  expect(startOf('week', '2026-12-24')).toBe('2026-12-18');
  expect(periodOf({ from: '2026-12-18' }, '2026-12-24')).toBe('week');
  expect(periodOf({ from: '2026-12-17' }, '2026-12-24')).toBe('days');
  expect(periodOf({}, '2026-12-24')).toBe('any');
});

test('lists and lengths', () => {
  expect(viewOf('my-favorites')).toBe('myFavorites');
  expect(viewOf('other')).toBe('all');
  expect([clock(5), clock(65), clock(3725)]).toEqual(['0:05', '1:05', '1:02:05']);
});
