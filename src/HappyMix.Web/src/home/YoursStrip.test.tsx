import { screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { HomeYours } from '@/api/generated';
import { renderInServer } from '@/test/render';
import { showsRiotRank } from './words';
import { YoursStrip } from './YoursStrip';

const yours: HomeYours = {
  coins: 584,
  coinsToday: 35,
  items: null,
  itemsChange: null,
  currency: 'USD',
  dota: { medal: 6, stars: 2, place: null, wins: 26, losses: 14 },
  cs2: null,
  lol: null,
};

test('shows coins and only the games I have', async () => {
  await renderInServer(<YoursStrip data={yours} hidden={new Set()} />);
  const links = screen.getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    '/app/servers/1/coins',
    '/app/servers/1/games/dota-2',
  ]);
  expect(links[0]).toHaveTextContent('584');
  expect(links[1]).toHaveTextContent('Ancient 2');
});

test('leaves out what I turned off', async () => {
  await renderInServer(<YoursStrip data={yours} hidden={new Set(['yours:coins'])} />);
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

test('shows my ranks as the games draw them, and asks for the Riot notice', async () => {
  const ranked: HomeYours = {
    ...yours,
    cs2: { level: 7, elo: 1480, winRate: 0.52, recent: null },
    lol: { tier: 'SILVER', division: 'IV', points: 8, wins: 108, losses: 44, flex: false },
  };
  const { container } = await renderInServer(<YoursStrip data={ranked} hidden={new Set()} />);
  // The Dota medal and its stars, the FACEIT level and the League crest.
  expect(container.querySelectorAll('img')).toHaveLength(4);
  expect(showsRiotRank(ranked, new Set())).toBe(true);
  expect(showsRiotRank(ranked, new Set(['yours:lol']))).toBe(false);
});

test('shows no rank picture and no Riot notice without a rank', async () => {
  const unranked: HomeYours = {
    ...yours,
    dota: { medal: null, stars: 0, place: null, wins: 0, losses: 0 },
    lol: { tier: null, division: null, points: 0, wins: 0, losses: 0, flex: false },
  };
  const { container } = await renderInServer(<YoursStrip data={unranked} hidden={new Set()} />);
  expect(container.querySelectorAll('img')).toHaveLength(0);
  expect(showsRiotRank(unranked, new Set())).toBe(false);
});
