import { expect, it } from 'vitest';
import { aside, landing } from '../src/roles/drag';

const heights = [50, 50, 80, 50];

it('a dragged row passes a neighbor once it covers half of it', () => {
  expect([0, 24, 25, 89, 90, 500].map((dy) => landing(heights, 0, dy))).toEqual([0, 0, 1, 1, 2, 3]);
  expect([-39, -40, -104, -105, -500].map((dy) => landing(heights, 3, dy))).toEqual([3, 2, 2, 1, 0]);
});

it('the rows between step aside by its height', () => {
  expect([0, 1, 2, 3].map((index) => aside(index, 0, 2, 50))).toEqual([0, -50, -50, 0]);
  expect([0, 1, 2, 3].map((index) => aside(index, 3, 1, 50))).toEqual([0, 50, 50, 0]);
  expect(aside(1, 1, 1, 50)).toBe(0);
});
