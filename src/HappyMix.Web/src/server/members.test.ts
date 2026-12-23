import { expect, test } from 'vitest';
import type { ServerMember } from '@/api/generated';
import { fits, offered } from './members';

const member = (rest: Partial<ServerMember>) =>
  ({ tier: 'member', presence: 'offline', game: null, voice: null, roles: [], titles: [], ...rest }) as ServerMember;

test('views count who is in them, and empty ones are left out', () => {
  const members = [
    member({ presence: 'busy', voice: { room: 'Lobby', last: null } }),
    member({ tier: 'regular', voice: { room: null, last: '2026-12-01T10:00:00Z' } }),
  ];
  expect(offered(members, true, 'all')).toEqual([
    { view: 'all', count: 2 },
    { view: 'regulars', count: 1 },
    { view: 'online', count: 1 },
    { view: 'voice', count: 1 },
  ]);
  expect(offered(members, false, 'playing').map(({ view }) => view)).toEqual(['all', 'regulars', 'playing', 'voice']);
  expect(members.map((item) => fits(item, 'voice'))).toEqual([true, false]);
});
