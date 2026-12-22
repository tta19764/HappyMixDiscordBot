import { expect, test } from 'vitest';
import { score } from './SearchDialog';

test('search finds words in any order and in any case', () => {
  expect(score('Oleh Kovalenko', 'kov ol')).toBeGreaterThan(0);
  expect(score('Події Плани', 'подІ')).toBeGreaterThan(0);
  expect(score('Oleh Kovalenko', 'max')).toBe(0);
});

test('the start of a name comes before the middle of a word', () => {
  expect(score('Anna Shevchenko', 'an')).toBeGreaterThan(score('Oleh Kovalenko-An', 'an'));
  expect(score('Oleh Anton', 'an')).toBeGreaterThan(score('Bohdan', 'an'));
});
