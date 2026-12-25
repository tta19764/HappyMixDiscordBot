import { expect, test } from 'vitest';
import {
  firstCombos,
  laneOf,
  laneResult,
  postOf,
  postOfOne,
  resized,
  withHero,
  withLane,
  withPosition,
} from './combos';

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

test('a lane says whether it is usually won, and its parts make a hundred', () => {
  expect(laneResult({ won: 28.75, lost: 42.5, games: 240 })).toEqual(['Cb_LaneBad', 29, 28, 43]);
  expect(laneResult({ won: 45, lost: 30, games: 240 })).toEqual(['Cb_LaneGood', 45, 25, 30]);
  expect(laneResult({ won: 36, lost: 34, games: 240 })[0]).toBe('Cb_LaneEven');
});

test('the list or one combo of it is posted', () => {
  expect(postOf({ ...firstCombos, sort: 'games' }, 5)).toMatchObject({ sort: 'games', games: null, count: 5 });
  const heroes = [
    { id: 129, name: 'Mars', imageUrl: null, position: 3 },
    { id: 26, name: 'Lion', imageUrl: null, position: 4 },
  ];
  const combo = { heroes, winRate: 56, synergy: 4, games: 4120, lane: null };
  expect(postOfOne({ ...firstCombos, games: 5000 }, combo)).toMatchObject({
    heroes: [129, 26],
    roles: [3, 4],
    losing: true,
    games: 100,
    count: 1,
  });
});
