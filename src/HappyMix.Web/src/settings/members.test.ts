import { expect, test } from 'vitest';
import type { MemberChoices } from '@/api/generated';
import { off, shows } from './members';

const member = (change: Partial<MemberChoices> = {}): MemberChoices => ({
  userId: '1',
  showsPlay: true,
  usesSteam: true,
  usesDiscord: true,
  hiddenGames: 0,
  sharesStats: true,
  steamAccounts: 0,
  steamVerified: false,
  tellsGroups: 0,
  hearsGroups: 0,
  quietUntil: null,
  recorded: null,
  discordShows: [],
  problem: null,
  ...change,
});

test('sources only count as off while the member shows what they play', () => {
  expect(off(member())).toEqual([]);
  expect(off(member({ usesSteam: false, sharesStats: false }))).toEqual(['steam', 'stats']);
  expect(off(member({ showsPlay: false, usesSteam: false }))).toEqual(['play']);
});

test('a game nobody recorded is both playing and a problem', () => {
  const unseen = member({ problem: 'unknown' });
  expect((['all', 'playing', 'problem', 'off'] as const).map((filter) => shows(unseen, filter))).toEqual([
    true,
    true,
    true,
    false,
  ]);
});
