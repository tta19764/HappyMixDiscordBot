import { expect, test } from 'vitest';
import type { MyGame } from '@/api/generated';
import { pick, places } from './list';

const game = (name: string, preference: MyGame['preference'], playedMinutes = 0, recentMinutes = 0): MyGame => ({
  key: name,
  name,
  preference,
  playedMinutes,
  recentMinutes,
  source: null,
  appId: null,
  url: null,
  imageUrl: null,
  fromSteam: false,
});
const games = [
  game('Rust', 'wont', 900),
  game('Dota 2', 'can', 60, 5),
  game('Factorio', 'want', 10),
  game('Portal', 'want'),
];
const names = (...options: [Parameters<typeof pick>[1], string, Parameters<typeof pick>[3]]) =>
  pick(games, ...options).map(({ name }) => name);

test('wanted games come first, and each order has its own', () => {
  expect(names('all', '', 'mark')).toEqual(['Factorio', 'Portal', 'Dota 2', 'Rust']);
  expect(names('all', '', 'hours')).toEqual(['Rust', 'Dota 2', 'Factorio', 'Portal']);
  expect(names('all', '', 'recent')[0]).toBe('Dota 2');
  expect(names('all', '', 'name')).toEqual(['Dota 2', 'Factorio', 'Portal', 'Rust']);
});

test('a game marked since the list was put in order stays where it was', () => {
  const placed = places(games);
  const marked = games.map((game) => (game.name === 'Portal' ? { ...game, preference: 'wont' as const } : game));
  expect(pick(marked, 'all', '', 'mark', placed).map(({ name }) => name)).toEqual(names('all', '', 'mark'));
  const wanted = pick(marked, 'want', '', 'mark', placed);
  expect(wanted.map(({ name, preference }) => [name, preference])).toEqual([
    ['Factorio', 'want'],
    ['Portal', 'wont'],
  ]);
  expect(pick(marked, 'want', '', 'mark').map(({ name }) => name)).toEqual(['Factorio']);
});

test('a mark and a part of the name narrow the list', () => {
  expect(names('want', 'OR', 'name')).toEqual(['Factorio', 'Portal']);
  expect(names('wont', 'or', 'name')).toEqual([]);
});
