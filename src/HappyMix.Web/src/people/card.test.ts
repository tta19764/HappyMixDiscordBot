import { expect, test } from 'vitest';
import type { MemberCard } from '@/api/generated';
import { asSeen, has, parts } from './card';

const card: MemberCard = {
  userId: '1',
  administrator: false,
  tier: 'member',
  about: null,
  color: null,
  pictureAt: null,
  titles: [{ kind: 'voice', allTime: true, times: 1 }],
  free: { state: 'now', at: 22, tomorrow: false },
  game: { name: 'Dota 2', since: '2026-12-22T18:00:00Z' },
  voice: { room: 'Lobby', last: null },
  groups: [{ id: 'a', name: 'Dota', imageAt: null }],
  dota: { medal: 5, stars: 4, place: null, wins: 12, losses: 8 },
  cs2: null,
  lol: null,
  mine: { hidden: [], about: null, color: null },
};

test('every part can be hidden on its own', () => {
  for (const part of parts) {
    expect(has(card, part)).toBe(true);
    const seen = asSeen(card, { hidden: [part], about: 'Hi', color: 'mint' });
    expect(parts.filter((item) => !has(seen, item))).toEqual([part]);
    expect(seen).toMatchObject({ about: 'Hi', color: 'mint' });
  }
});
