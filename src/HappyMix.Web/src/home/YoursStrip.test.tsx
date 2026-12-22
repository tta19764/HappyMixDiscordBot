import { screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { HomeYours } from '@/api/generated';
import { renderInServer } from '@/test/render';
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
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/coins/1', '/game-features/1/dota-2']);
  expect(links[0]).toHaveTextContent('584');
  expect(links[1]).toHaveTextContent('Ancient 2');
});

test('leaves out what I turned off', async () => {
  await renderInServer(<YoursStrip data={yours} hidden={new Set(['yours:coins'])} />);
  expect(screen.getAllByRole('link')).toHaveLength(1);
});
