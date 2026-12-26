import type { HomeBirthday, HomeTitle, HomeWeekBoard, HomeYours } from '@/api/generated';
import { rankName } from '@/components/rankName';
import type { TextKey } from '@/lib/textKey';

type T = ((key: TextKey, ...values: (string | number)[]) => string) & {
  count: (key: TextKey, count: number, ...values: (string | number)[]) => string;
};
interface Format {
  number: (value: number, digits?: number) => string;
  signed: (value: number) => string;
  percent: (value: number) => string;
  money: (value: number, currency: string, signed?: boolean) => string;
}

export const gameName = (slug: string) => (slug === 'cs2' ? 'CS2' : 'Dota 2');

export const yoursItems = ['coins', 'items', 'dota', 'cs2', 'lol'] as const;
export type YoursItem = (typeof yoursItems)[number];

/** The tiles this person has: their games only, and no coins or items where those are off or not linked. */
export const availableItems = (yours: HomeYours) => yoursItems.filter((item) => yours[item] !== null);

/** Whether a League rank is on the page: Riot wants its notice there. */
export const showsRiotRank = (yours: HomeYours | undefined, hidden: ReadonlySet<string>) =>
  !!yours?.lol?.tier && !hidden.has('yours') && !hidden.has('yours:lol');

export interface Tile {
  /** The page of the server it opens. */
  page: string;
  value: string;
  note: string;
  /** Up or down since before. */
  trend?: number;
}

/** What a tile says, or null for something this person doesn't have. */
export function tileOf(t: T, format: Format, data: HomeYours, item: YoursItem): Tile | null {
  const record = (wins: number, losses: number, key: TextKey) =>
    wins + losses === 0 ? t('Yours_NoGames') : t(key, format.number(wins), format.number(losses));

  const { coins, coinsToday, items, itemsChange, currency, dota, cs2, lol } = data;
  if (item === 'coins' && coins !== null)
    return {
      page: 'coins',
      value: format.number(coins),
      note: coinsToday === 0 ? t('Yours_CoinsNone') : t('Yours_CoinsToday', format.signed(coinsToday)),
      trend: coinsToday,
    };
  if (item === 'items' && items !== null)
    return {
      page: 'inventory',
      value: format.money(items, currency),
      note: itemsChange ? t('Yours_ItemsChange', format.money(itemsChange, currency, true)) : t('Yours_ItemsSame'),
      trend: itemsChange ?? 0,
    };
  if (item === 'dota' && dota)
    return {
      page: 'games/dota-2',
      value: rankName(t, format, item, data),
      note: record(dota.wins, dota.losses, 'Yours_Month'),
    };
  if (item === 'cs2' && cs2)
    return {
      page: 'games/cs2',
      value: rankName(t, format, item, data),
      note: [
        cs2.elo && t('Yours_Elo', format.number(cs2.elo)),
        cs2.winRate !== null && t('Yours_Winrate', format.percent(cs2.winRate)),
      ]
        .filter(Boolean)
        .join(', '),
    };
  if (item === 'lol' && lol)
    return {
      page: 'games/league-of-legends',
      value: rankName(t, format, item, data),
      note: lol.tier
        ? `${t('Yours_Points', lol.points)}, ${record(lol.wins, lol.losses, 'Yours_Season')}`
        : 'League of Legends',
    };
  return null;
}

export const boardNames: Record<HomeWeekBoard['kind'], TextKey> = {
  voice: 'Week_Voice',
  messages: 'Week_Messages',
  games: 'Week_Games',
  dotaWinrate: 'Week_DotaWinrate',
};

/** A place's score: hours for time, a whole number for the rest. */
export const boardScore = (format: Format, { kind }: HomeWeekBoard, score: number) =>
  kind === 'voice' || kind === 'games'
    ? score < 36_000
      ? format.number(score / 3600, 1)
      : format.number(Math.round(score / 3600))
    : format.number(Math.round(score));

export const titleKeys: Record<HomeTitle['kind'], TextKey> = {
  voice: 'Title_Voice_week',
  messages: 'Title_Messages_week',
  games: 'Title_Games_week',
  dotaWinrate: 'Title_DotaWinrate_week',
};

/** What a title was won with. */
export function titleLine(t: T, format: Format, title: HomeTitle) {
  if (title.kind === 'dotaWinrate') {
    const [rate = '0', matches = '0'] = title.value.split('/');
    return t('Happening_WinrateLine', format.percent(Number(rate)), matches);
  }
  const value = Number(title.value);
  if (title.kind === 'messages') return t.count('Happening_MessagesLine', value, format.number(value));
  const time =
    value >= 3600
      ? t('Hours', format.number(Math.round(value / 3600)))
      : t('Minutes', Math.max(1, Math.round(value / 60)));
  return t(title.kind === 'voice' ? 'Happening_VoiceLine' : 'Happening_GamesLine', time);
}

export const birthdayText = (t: T, birthday: HomeBirthday, name: string, day: string) =>
  birthday.inDays === 0
    ? t('Happening_BirthdayToday', name)
    : birthday.inDays === 1
      ? t('Happening_BirthdayTomorrow', name)
      : t('Happening_BirthdaySoon', name, day);
