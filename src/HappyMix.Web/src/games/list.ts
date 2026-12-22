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

/** Each game's mark when the list was last put in order. */
export const places = (games: MyGame[]): ReadonlyMap<string, GamePreference> =>
  new Map(games.map((game) => [game.key, game.preference]));

/**
 * The games with this mark whose name has the text, in the chosen order. A game marked since stays where it was, so
 * that nothing jumps away under the pointer.
 */
export function pick(
  games: MyGame[],
  mark: GamePreference | 'all',
  text: string,
  sort: Sort,
  placed: ReadonlyMap<string, GamePreference> = places(games),
) {
  const search = text.trim().toLocaleLowerCase();
  return games
    .map((now) => ({ now, game: { ...now, preference: placed.get(now.key) ?? now.preference } }))
    .filter(
      ({ game }) => (mark === 'all' || game.preference === mark) && game.name.toLocaleLowerCase().includes(search),
    )
    .sort((one, other) => orders[sort].reduce((result, order) => result || order(one.game, other.game), 0))
    .map(({ now }) => now);
}
