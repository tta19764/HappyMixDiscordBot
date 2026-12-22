import { expect, test } from 'vitest';
import type { GroupCard } from '@/api/generated';
import { marked } from './GamesTab';
import { findGroups } from './GroupsPage';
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
