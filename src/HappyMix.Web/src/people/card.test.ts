import { expect, test } from 'vitest';
import type { MemberCard } from '@/api/generated';
import { asSeen, cardFill, cardPicture, has, parts, plain } from './card';

const card: MemberCard = {
  userId: '1',
  administrator: false,
  tier: 'member',
  about: null,
  color: null,
  color2: null,
  full: false,
  place: null,
  layout: null,
  wide: null,
  banner: null,
  scene: null,
  rules: null,
  pictureAt: null,
  roles: [{ id: '9', name: 'Coach', color: null, administrator: false, look: null }],
  titles: [{ kind: 'voice', allTime: true, times: 1 }],
  free: { state: 'now', at: 22, tomorrow: false },
  game: { name: 'Dota 2', since: '2026-12-22T18:00:00Z', imageUrl: null },
  voice: { room: 'Lobby', last: null },
  groups: [{ id: 'a', name: 'Dota', imageAt: null }],
  dota: { medal: 5, stars: 4, place: null, wins: 12, losses: 8 },
  cs2: null,
  lol: null,
  mine: null,
};

test('every part can be hidden on its own', () => {
  for (const part of parts) {
    expect(has(card, part)).toBe(true);
    const seen = asSeen(card, { ...plain, hidden: [part], about: 'Hi', color: 'mint' });
    expect(parts.filter((item) => !has(seen, item))).toEqual([part]);
    expect(seen).toMatchObject({ about: 'Hi', color: 'mint' });
  }
});

test('the Discord banner shows only when it is chosen, and before the own picture', () => {
  const own = {
    ...card,
    pictureAt: '2026-12-22T18:00:00Z',
    rules: { movingPictures: true, megabytes: 8, discordBanner: 'https://cdn.discordapp.com/banners/1/a_2.gif' },
  };
  const place = { x: 0, y: 1, zoom: 2 };
  expect(cardPicture('5', asSeen(own, { ...plain, place }))).toMatchObject({
    src: expect.stringContaining('/servers/5/members/1/card/picture?v='),
    place,
  });
  expect(cardPicture('5', asSeen(own, { ...plain, place, discordBanner: true }))).toEqual({
    src: own.rules.discordBanner,
  });
});

test('one color fills the profile and two blend', () => {
  expect(cardFill({ ...card, color: 'mint' })).toBe('var(--hm-c-mint)');
  expect(cardFill({ ...card, color: '#a1b2c3' })).toBe('#a1b2c3');
  expect(cardFill(card)).toMatch(/^var\(--hm-c-\w+\)$/);
  expect(cardFill({ ...card, color: 'mint', color2: '#a1b2c3' })).toMatch(/^linear-gradient\(.*mint.*#a1b2c3/);
});
