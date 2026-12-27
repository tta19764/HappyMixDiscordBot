import type { SeasonBefore, SeasonChoice } from '@/api/generated';
import type { Text, TextKey } from '@/lib/textKey';
import { signed } from './faceit';

/** A FACEIT season by its number, or all time. */
export type Season = number | 'all';

// What is needed of the texts and formats, without the files of the site they are in: the app has its own.
type T = Text & { count: (key: TextKey, count: number) => string };
interface Numbers {
  number: (value: number, digits?: number) => string;
  percent: (value: number) => string;
}
interface Dates {
  date: (at: string) => string;
  dateOf: (at: string) => string;
  range: (from: string, to: string) => string;
}

/** The season of an address; without one the server chooses. */
export const readSeason = (value: unknown): Season | undefined => {
  const number = Number(value);
  return value === 'all' ? 'all' : Number.isInteger(number) && number > 0 && number < 1000 ? number : undefined;
};

export const chosenSeason = (choice: SeasonChoice | null): Season => choice?.chosen ?? 'all';

/** The seasons to choose from with their dates, the newest first and all time last. */
export const seasonOptions = (t: T, format: Dates, { seasons, current }: SeasonChoice, now = new Date()) => [
  ...seasons.map(({ number, startsAt, endsAt }) => {
    // Between two seasons the last one is over already.
    const goes = number === current && !(endsAt && Date.parse(endsAt) <= now.getTime());
    return {
      value: String(number),
      label: t(goes ? 'Season_Now' : 'Season_Faceit', number),
      dates: goes
        ? t('Season_Since', format.date(startsAt))
        : endsAt
          ? format.range(format.dateOf(startsAt), format.dateOf(endsAt))
          : t('Season_NoEnd', format.date(startsAt)),
    };
  }),
  { value: 'all', label: t('Season_All'), dates: undefined },
];

/** What to know about the chosen season: how much of it is saved, and that some is missing. */
export function seasonNotes(t: T, format: Dates, { seasons, chosen, reading, readFrom }: SeasonChoice) {
  if (chosen === null) return { about: t('Season_AllNote'), missing: undefined };
  const matches = seasons.find(({ number }) => number === chosen)?.matches ?? 0;
  return {
    about: `${t.count('Season_Matches', matches)}. ${t('Season_Whose')}`,
    missing: reading ? (readFrom ? t('Season_Reading', format.date(readFrom)) : t('Season_ReadingAll')) : undefined,
  };
}

export interface SeasonNumbers {
  winRate: number | null;
  killDeath: number | null;
  damagePerRound: number | null;
}

/** How someone's numbers changed since the season before, counted from what the page shows of both. */
export function seasonChanges(t: T, format: Numbers, now: SeasonNumbers, before: SeasonBefore) {
  const change = (key: keyof SeasonNumbers, name: TextKey, digits: number, unit = '') => {
    const [one, other] = [now[key], before[key]];
    if (one === null || other === null) return [];
    const difference = Number(one.toFixed(digits)) - Number(other.toFixed(digits));
    const value = Number(difference.toFixed(digits));
    return [
      {
        key,
        name: t(name),
        value,
        text: signed(value, (size) => format.number(size, value === 0 ? 0 : digits)) + unit,
      },
    ];
  };
  return [
    ...change('winRate', 'Stat_WinRate', 0, '%'),
    ...change('killDeath', 'Stat_killDeath', 2),
    ...change('damagePerRound', 'Stat_damagePerRound', 1),
  ];
}

/** Someone's season in a few words: 42 games, 55% wins, K/D 1.12, ADR 80.4. */
export const seasonFacts = (t: T, format: Numbers, now: SeasonNumbers & { matches: number }) => [
  t.count('Stat_Games', now.matches),
  ...(now.winRate === null ? [] : [t('Yours_Winrate', format.percent(now.winRate))]),
  ...(now.killDeath === null ? [] : [`${t('Stat_killDeath')} ${format.number(now.killDeath, 2)}`]),
  ...(now.damagePerRound === null ? [] : [`${t('Stat_damagePerRound')} ${format.number(now.damagePerRound, 1)}`]),
];
