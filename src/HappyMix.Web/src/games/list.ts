import type { GamePreference, MyGame } from '@/api/generated';

export const marks = ['want', 'can', 'wont'] as const satisfies GamePreference[];
export const sorts = ['mark', 'hours', 'recent', 'name'] as const;
export type Sort = (typeof sorts)[number];

const byName = (one: MyGame, other: MyGame) => one.name.localeCompare(other.name);
const byHours = (one: MyGame, other: MyGame) => (other.playedMinutes ?? 0) - (one.playedMinutes ?? 0);
const byRecent = (one: MyGame, other: MyGame) => (other.recentMinutes ?? 0) - (one.recentMinutes ?? 0);
const byMark = (one: MyGame, other: MyGame) => marks.indexOf(one.preference) - marks.indexOf(other.preference);

const orders: Record<Sort, ((one: MyGame, other: MyGame) => number)[]> = {
  mark: [byMark, byRecent, byHours, byName],
  hours: [byHours, byName],
  recent: [byRecent, byHours, byName],
  name: [byName],
};

/** The games with this mark whose name has the text, in the chosen order. */
export function pick(games: MyGame[], mark: GamePreference | 'all', text: string, sort: Sort) {
  const search = text.trim().toLocaleLowerCase();
  return games
    .filter((game) => (mark === 'all' || game.preference === mark) && game.name.toLocaleLowerCase().includes(search))
    .sort((one, other) => orders[sort].reduce((result, order) => result || order(one, other), 0));
}
