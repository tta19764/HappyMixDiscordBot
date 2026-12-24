import { expect, it } from 'vitest';
import { amount, grouped } from '../src/admin/amount';
import { createFormat } from '../src/format';
import { createText } from '../src/text';

it('writes a length of time in its largest whole unit', () => {
  const t = createText('en');
  const format = createFormat(t, 'UTC');
  expect([5, 60, 90, 1440, 2880, 43_200].map((minutes) => amount(t, format, minutes))).toEqual([
    '5 min',
    '1 h',
    '1 h 30 min',
    '24 h',
    '2 days',
    '30 days',
  ]);
});

it('groups in the order things first come', () => {
  expect(grouped(['a1', 'b1', 'a2'], (item) => item[0])).toEqual([
    ['a', ['a1', 'a2']],
    ['b', ['b1']],
  ]);
});
