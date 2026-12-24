import { expect, test } from 'vitest';
import { firstCombos, laneOf, resized, withHero, withLane, withPosition } from './combos';

test('a lane chooses its positions and makes the combo big enough', () => {
  expect(withLane(firstCombos, 'off')).toMatchObject({ size: 2, roles: [3, 4] });
  expect(withLane({ ...firstCombos, sort: 'lane' }, 'cores')).toMatchObject({ size: 3, sort: 'strength' });
  expect(withLane(resized(firstCombos, 4), 'safe').size).toBe(4);
  expect(laneOf([5, 1])).toBe('safe');
  expect(laneOf([])).toBe('any');
  expect(laneOf([1, 3])).toBeUndefined();
});

test('positions and heroes are switched on and off', () => {
  const two = withPosition(withPosition(firstCombos, 4), 3);
  expect(laneOf(two.roles)).toBe('off');
  expect(withPosition(two, 1)).toMatchObject({ size: 3, roles: [4, 3, 1] });
  expect(withPosition(two, 4).roles).toEqual([3]);
  expect(withHero(withHero(firstCombos, 41), 41).heroes).toEqual([]);
  expect([1, 2, 3, 4, 5, 6].reduce(withHero, firstCombos)).toMatchObject({ size: 5, heroes: [1, 2, 3, 4, 5] });
  expect(resized(withPosition(two, 1), 2).roles).toEqual([4, 3]);
});
