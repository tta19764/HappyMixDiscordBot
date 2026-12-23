import { expect, test } from 'vitest';
import { axis, readChoice, toggleTag } from './filter';

test('an address keeps only choices that exist, without the defaults', () => {
  expect(readChoice({ q: 550, show: 'all', sort: 'value', min: '12.5', tags: 'Type:Rifle' })).toEqual({
    q: '550',
    min: 12.5,
    tags: 'Type:Rifle',
  });
  expect(readChoice({ show: 'x', min: -1, tags: '', prices: 'steam' })).toEqual({});
  expect(readChoice({ prices: 'csFloat' })).toEqual({ prices: 'csFloat' });
});

test('tags are picked, taken away, and start anew in another game', () => {
  const one = toggleTag({ q: 'red' }, 'cs2', 'Type:Rifle');
  expect(one).toEqual({ q: 'red', game: 'cs2', tags: 'Type:Rifle' });
  const two = toggleTag(one, 'cs2', 'Exterior:WearCategory1');
  expect(two.tags).toBe('Type:Rifle,Exterior:WearCategory1');
  expect(toggleTag(two, 'cs2', 'Type:Rifle').tags).toBe('Exterior:WearCategory1');
  expect(toggleTag(two, 'dota2', 'Hero:axe').tags).toBe('Hero:axe');
  expect(toggleTag(one, 'cs2', 'Type:Rifle').tags).toBeUndefined();
});

test('the lines of the chart hold every value', () => {
  for (const values of [
    [0, 0],
    [5, 5],
    [1412, 1530, 1498],
    [0.03, 0.09],
    [980, 1020],
  ]) {
    const { from, to, marks } = axis(values);
    expect(from).toBeLessThanOrEqual(Math.min(...values));
    expect(to).toBeGreaterThanOrEqual(Math.max(...values));
    expect(marks.length).toBeGreaterThan(1);
    expect(marks.length).toBeLessThan(6);
  }
});
