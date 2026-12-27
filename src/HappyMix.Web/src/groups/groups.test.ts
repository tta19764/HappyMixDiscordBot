import { expect, test } from 'vitest';
import type { GroupCard, GroupMatch } from '@/api/generated';
import { frames, move, place } from '@/components/crop';
import { findGroups, marked } from './rules';
import { together } from './stats';
import { gameEntry } from './steam';

const group = (name: string, relation: GroupCard['relation'], open = false, games: string[] = []) =>
  ({ name, relation, open, games, tags: [], description: null }) as unknown as GroupCard;

test('groups are found by name and game, and invitations are shown apart', () => {
  const groups = [
    group('Raiders', 'organizer'),
    group('Chess club', 'none', true, ['Chess']),
    group('Secret', 'none'),
    group('Night shift', 'invited', true),
  ];
  const names = (view: 'mine' | 'open' | 'all', text = '') => findGroups(groups, view, text).map((item) => item.name);
  expect(names('mine')).toEqual(['Raiders']);
  expect(names('open')).toEqual(['Chess club']);
  expect(names('all')).toEqual(['Raiders', 'Chess club', 'Secret']);
  expect(names('all', 'CHESS')).toEqual(['Chess club']);
});

test('a Steam link gives the number and the name', () => {
  expect(gameEntry('https://store.steampowered.com/app/730/CounterStrike_2/?l=english')).toEqual({
    name: 'CounterStrike 2',
    steam: '730',
  });
  expect(gameEntry('store.steampowered.com/app/570')).toEqual({ name: 'Steam 570', steam: '570' });
  expect(gameEntry(' 1942 ')).toEqual({ name: '1942', steam: null });
});

test('a member has one answer per game', () => {
  const game = { want: ['1', '2'], can: ['3'], wont: [] } as never;
  expect(marked(game, '1', 'can')).toEqual({ want: ['2'], can: ['3', '1'], wont: [] });
});

test('games together are added up', () => {
  const match = (day: number, won: boolean | null, players: [string, string][]) =>
    ({
      won,
      map: null,
      seconds: day * 60,
      startedAt: `2026-12-0${day}T20:00:00Z`,
      players: players.map(([userId, pick]) => ({ userId, pick, imageUrl: null, ours: true })),
    }) as unknown as GroupMatch;
  // Two accounts of one member are one member.
  expect(
    together([
      match(1, true, [
        ['1', 'Axe'],
        ['1', 'Lion'],
      ]),
    ]).members,
  ).toBe(1);
  const total = together([
    match(3, true, [
      ['2', 'Lion'],
      ['1', 'Axe'],
    ]),
    match(2, true, [
      ['1', 'Axe'],
      ['2', 'Luna'],
    ]),
    match(1, false, [
      ['1', 'Axe'],
      ['3', 'Lion'],
    ]),
  ]);
  expect(total).toMatchObject({ won: 2, lost: 1, streak: 2, seconds: 120, members: 2 });
  expect(total.pairs[0]).toEqual({ first: '1', second: '2', games: 2, wins: 2 });
  expect(total.picks[0]).toMatchObject({ name: 'Axe', games: 3, mostBy: '1' });
  // Matches of older seasons come without their length.
  const timed = match(4, true, [['1', 'Axe']]);
  expect(together([timed, { ...timed, seconds: 0 }]).seconds).toBe(240);
  expect(together([])).toMatchObject({ won: 0, streak: 0, seconds: 0, picks: [], pairs: [] });
});

test('a picture always covers its frame', () => {
  const frame = { width: 1200, height: 600 };
  const tall = { width: 600, height: 1200 };
  const middle = { zoom: 1, x: 0.5, y: 0.5 };
  expect(place(tall, frame, middle)).toEqual({ left: 0, top: -900, width: 1200, height: 2400 });
  // It has no room to the sides, and stops at its edge.
  expect(move(tall, frame, middle, 300, 180)).toEqual({ zoom: 1, x: 0.5, y: 0.4 });
  const end = move(tall, frame, { ...middle, zoom: 2 }, -9999, -9999);
  const at = place(tall, frame, end);
  expect([at.left + at.width, at.top + at.height]).toEqual([frame.width, frame.height]);
  const square = place(tall, frames.image, middle);
  expect([square.left, square.width, square.height]).toEqual([0, 640, 1280]);
});
