import { expect, test } from 'vitest';
import type { SeasonBefore, SeasonChoice } from '@/api/generated';
import { createFormat } from '@/lib/format';
import type { T } from '@/lib/useText';
import { chosenSeason, readSeason, seasonChanges, seasonFacts, seasonNotes, seasonOptions } from './seasons';

const say = (key: string, ...values: unknown[]) => [key, ...values].join(' ');
const t = Object.assign(say, { count: say, language: 'en' }) as unknown as T;
const format = createFormat(t, 'Europe/Kyiv');
const choice: SeasonChoice = {
  seasons: [
    { number: 10, startsAt: '2026-12-09T12:00:00Z', endsAt: null, matches: 14 },
    { number: 9, startsAt: '2026-08-05T00:00:00Z', endsAt: '2026-12-08T16:00:00Z', matches: 90 },
    { number: 4, startsAt: '2024-11-26T00:00:00Z', endsAt: null, matches: 3 },
  ],
  current: 10,
  chosen: 9,
  reading: false,
  readFrom: null,
};

test('the address gives a season or all time, and nothing else', () => {
  expect([9, '9', 'all', 'last', 0, -1, 1.5, '', undefined, null].map(readSeason)).toEqual([
    9,
    9,
    'all',
    ...Array(7).fill(undefined),
  ]);
  expect([chosenSeason(choice), chosenSeason({ ...choice, chosen: null }), chosenSeason(null)]).toEqual([
    9,
    'all',
    'all',
  ]);
});

test('seasons are listed with their dates', () => {
  const options = seasonOptions(t, format, choice, new Date('2026-12-20T12:00:00Z'));
  expect(options.map(({ value, label, dates }) => [value, label, dates])).toEqual([
    ['10', 'Season_Now 10', 'Season_Since 9 Dec 2026'],
    ['9', 'Season_Faceit 9', format.range('2026-08-05', '2026-12-08')],
    ['4', 'Season_Faceit 4', 'Season_NoEnd 26 Nov 2024'],
    ['all', 'Season_All', undefined],
  ]);
  // Between two seasons the last one is over, though none has begun since.
  const [last] = seasonOptions(
    t,
    format,
    { ...choice, current: 9, seasons: choice.seasons.slice(1) },
    new Date('2026-12-09T03:00:00Z'),
  );
  expect(last).toMatchObject({ label: 'Season_Faceit 9', dates: format.range('2026-08-05', '2026-12-08') });
});

test('a season that isn’t whole says so', () => {
  expect(seasonNotes(t, format, choice)).toEqual({ about: 'Season_Matches 90. Season_Whose', missing: undefined });
  expect(seasonNotes(t, format, { ...choice, reading: true }).missing).toBe('Season_ReadingAll');
  expect(seasonNotes(t, format, { ...choice, reading: true, readFrom: '2026-10-01T10:00:00Z' }).missing).toBe(
    'Season_Reading 1 Oct 2026',
  );
  expect(seasonNotes(t, format, { ...choice, chosen: null }).about).toBe('Season_AllNote');
});

test('changes are counted from the numbers as they are shown', () => {
  const before = { season: 9, games: 90, winRate: 50.4, killDeath: 1.104, damagePerRound: 80, elo: 1500 };
  const now = { matches: 14, winRate: 57.6, killDeath: 1.096, damagePerRound: 78.96 };
  const change = (value: SeasonBefore) => seasonChanges(t, format, now, value).map(({ name, text }) => [name, text]);
  expect(change(before)).toEqual([
    ['Stat_WinRate', '+8%'],
    ['Stat_killDeath', '0'],
    ['Stat_damagePerRound', '−1.0'],
  ]);
  // Damage per round is younger than the first seasons.
  expect(change({ ...before, damagePerRound: null })).toHaveLength(2);
  expect(seasonFacts(t, format, now)).toEqual([
    'Stat_Games 14',
    'Yours_Winrate 58%',
    'Stat_killDeath 1.10',
    'Stat_damagePerRound 79.0',
  ]);
});
