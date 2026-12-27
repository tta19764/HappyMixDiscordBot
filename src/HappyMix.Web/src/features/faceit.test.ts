import { expect, test } from 'vitest';
import type { FaceitPlayer, TeamMap } from '@/api/generated';
import { duels, inOrder, markOf, roomStatus, signed, sparkline, standing, withPlayer } from './faceit';

test('a team has at most its size', () => {
  expect(withPlayer(['1'], '2', 5)).toEqual(['1', '2']);
  expect(withPlayer(['1', '2'], '1', 5)).toEqual(['2']);
  expect(withPlayer(['1', '2'], '3', 2)).toEqual(['1', '2']);
  expect(withPlayer(['1', '2'], '2', 2)).toEqual(['1']);
});

test('without Elo someone has no rank yet, or played in a season that is over', () => {
  const t = Object.assign((key: string, ...values: unknown[]) => [key, ...values].join(' '), {
    count: (key: string, count: number) => `${key} ${count}`,
  });
  const say = (elo: number | null, over: boolean) => standing(t, { elo, matches: 6 }, String, over);
  expect([say(1500, false), say(null, false), say(null, true)]).toEqual([
    'Yours_Elo 1500',
    'Fc_NoRank',
    'Stat_Games 6',
  ]);
});

test('changes have a sign and people without a week come last', () => {
  expect([25, -12, 0].map((value) => signed(value, String))).toEqual(['+25', '−12', '0']);
  const players = [
    { userId: 'a', week: null },
    { userId: 'b', week: -5 },
    { userId: 'c', week: 40 },
  ] as FaceitPlayer[];
  expect(inOrder(players, 'week').map((player) => player.userId)).toEqual(['c', 'b', 'a']);
  expect(inOrder(players, 'elo')).toBe(players);
});

test('maps are compared with the opponents’', () => {
  const maps = (ratings: Record<string, number>) =>
    Object.entries(ratings).map(([id, rating]) => ({ id, name: id, rating, games: 0, players: [] })) as TeamMap[];
  const found = duels(
    maps({ mirage: 58, nuke: 50, dust2: 47, cache: 45 }),
    maps({ mirage: 57, nuke: 42, dust2: 52, cache: 45 }),
  );
  expect(found.maps.map((map) => [map.id, map.edge])).toEqual([
    ['nuke', 8],
    ['mirage', 1],
    ['cache', 0],
    ['dust2', -5],
  ]);
  expect(found.marked).toBe(2);
  expect([0, 1, 2, 3, 4].map((index) => markOf(index, 5, 2))).toEqual(['pick', 'pick', undefined, 'ban', 'ban']);
  expect(duels(maps({ mirage: 50 }), maps({ mirage: 50 })).marked).toBe(0);
  expect(duels([], [])).toEqual({ maps: [], marked: 0 });
});

test('unknown words for where a match is are not shown', () => {
  expect(roomStatus('VOTING')).toBe('Fc_Status_voting');
  expect(roomStatus('SOMETHING_NEW')).toBeUndefined();
});

test('a small line fills its box, and stays in the middle when nothing changed', () => {
  expect(sparkline([1, 3, 2])).toBe('0,100 50,0 100,50');
  expect(sparkline([5, 5])).toBe('0,50 100,50');
});
