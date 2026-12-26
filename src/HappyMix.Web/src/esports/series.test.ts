import { expect, test } from 'vitest';
import type { EsportsSeries } from '@/api/generated';
import { byDay, record, wouldPay } from './series';

const series = (change: Partial<EsportsSeries>): EsportsSeries => ({
  id: 1,
  state: 'finished',
  league: 'Major',
  leagueImageUrl: null,
  season: null,
  tournament: 'Playoffs',
  stage: null,
  tier: null,
  start: '2026-12-22T18:00:00Z',
  end: null,
  bestOf: 3,
  teams: [],
  winnerId: 1,
  maps: [],
  streams: [],
  bets: null,
  ...change,
});

test('a bet pays its share of everything that is bet', () => {
  const bets = {
    open: true,
    left: null,
    noCoefficient: false,
    teams: [
      { teamId: 1, staked: 100, pays: 3, mine: 0 },
      { teamId: 2, staked: 200, pays: 1.5, mine: 0 },
    ],
  };
  expect(wouldPay(bets, 1, 100)).toBe(200);
  expect(wouldPay(bets, 2, 50)).toBe(70);
  // The only one who bet gets the coins back.
  expect(
    wouldPay(
      { open: true, left: null, noCoefficient: false, teams: [{ teamId: 1, staked: 0, pays: null, mine: 0 }] },
      1,
      10,
    ),
  ).toBe(10);
  // Bookmakers pay their coefficient, whatever others bet.
  expect(
    wouldPay(
      { open: true, left: 500, noCoefficient: false, teams: [{ teamId: 1, staked: 900, pays: 1.15, mine: 0 }] },
      1,
      100,
    ),
  ).toBe(115);
});

test('series are put under their days, without a time last', () => {
  const days = byDay(
    [series({ id: 1, start: null }), series({ id: 2, start: '2026-12-23T10:00:00Z' }), series({ id: 3 })],
    (at) => at.slice(0, 10),
  );
  expect(days.map(([day, items]) => [day, items.map(({ id }) => id)])).toEqual([
    ['2026-12-22', [3]],
    ['2026-12-23', [2]],
    ['', [1]],
  ]);
});

test('a team’s record counts series and maps', () => {
  const map = (name: string | null, winnerId: number | null) => ({
    number: 1,
    name,
    winnerId,
    live: false,
    rounds: [],
    seconds: null,
  });
  const result = record(
    [
      series({ winnerId: 1, maps: [map('Nuke', 1), map('Mirage', 2), map('Nuke', 1)] }),
      series({ winnerId: 2, maps: [map('Mirage', 2), map(null, 2)] }),
      series({ state: 'live', winnerId: null, maps: [map('Nuke', 2)] }),
    ],
    1,
  );
  expect(result).toMatchObject({ won: 1, lost: 1, mapsWon: 2, mapsLost: 3 });
  expect(result.maps).toEqual([
    { name: 'Mirage', won: 0, lost: 2 },
    { name: 'Nuke', won: 2, lost: 0 },
  ]);
});
