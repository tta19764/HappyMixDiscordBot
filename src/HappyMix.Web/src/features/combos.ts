import type { ComboLane, ComboPostInput, ComboRow, ComboSort, MetaRank } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';
import { metaPositions } from './names';

export interface ComboFilter {
  size: number;
  /** Positions 1 to 5 that have to be filled. */
  roles: number[];
  heroes: number[];
  rank: MetaRank;
  sort: ComboSort;
  /** Also combos that win less than half of their games. */
  losing: boolean;
  /** How many games every pair needs together; without it the server asks for as many as still leave a list. */
  games?: number;
}

export const comboSizes = [2, 3, 4, 5];
export const comboGames = [100, 250, 500, 1000, 2000, 5000];
export const comboPositions = [1, 2, 3, 4, 5];
export const positionName = (position: number): TextKey => metaPositions[position] ?? 'Meta_Pos_0';
export const firstCombos: ComboFilter = {
  size: 2,
  roles: [],
  heroes: [],
  rank: 'all',
  sort: 'strength',
  losing: false,
};

export type ComboLaneKey = 'any' | 'safe' | 'off' | 'mid' | 'cores';
export const comboLanes: Record<ComboLaneKey, { label: TextKey; roles: number[]; icon?: IconName }> = {
  any: { label: 'Cb_Lane_any', roles: [] },
  safe: { label: 'Cb_Lane_safe', roles: [1, 5], icon: 'pos1' },
  off: { label: 'Cb_Lane_off', roles: [3, 4], icon: 'pos3' },
  mid: { label: 'Cb_Lane_mid', roles: [2, 4], icon: 'pos2' },
  cores: { label: 'Cb_Lane_cores', roles: [1, 2, 3] },
};
export const comboLaneKeys = Object.keys(comboLanes) as ComboLaneKey[];

export const comboSorts: Record<ComboSort, TextKey> = {
  strength: 'Cb_Sort_strength',
  synergy: 'Cb_Sort_synergy',
  lane: 'Cb_Sort_lane',
  winRate: 'Cb_Sort_winRate',
  games: 'Cb_Sort_games',
};
/** Only two heroes have a lane and a counted win rate of their own; for more the strongest have the highest estimate. */
export const sortsFor = (size: number): ComboSort[] =>
  size === 2 ? ['strength', 'winRate', 'games', 'synergy', 'lane'] : ['strength', 'games', 'synergy'];

/** How a lane usually ends: its text, and the percent won, even and lost. */
export function laneResult({ won, lost }: ComboLane): [TextKey, number, number, number] {
  const [wins, losses] = [Math.round(won), Math.round(lost)];
  const key = won - lost >= 5 ? 'Cb_LaneGood' : lost - won >= 5 ? 'Cb_LaneBad' : 'Cb_LaneEven';
  return [key, wins, Math.max(0, 100 - wins - losses), losses];
}

export type ComboPost = Omit<ComboPostInput, 'channelId'>;
export const postCounts = [3, 5, 10];
/** What to post: the first of the list, or one combo as it is listed. */
export const postOf = (filter: ComboFilter, count: number): ComboPost => ({
  ...filter,
  games: filter.games ?? null,
  count,
});
export const postOfOne = (filter: ComboFilter, combo: ComboRow): ComboPost => ({
  ...filter,
  heroes: combo.heroes.map(({ id }) => id),
  roles: combo.heroes.map(({ position }) => position),
  // It is on the list already, whatever else would be asked of it.
  losing: true,
  games: comboGames[0] ?? null,
  count: 1,
});

/** The lane whose positions are chosen, if it is one of the list. */
export const laneOf = (roles: number[]) =>
  comboLaneKeys.find((key) => comboLanes[key].roles.join() === roles.toSorted((one, other) => one - other).join());

/** More positions or heroes than fit make the combo bigger. */
const grown = (filter: ComboFilter): ComboFilter =>
  resized(filter, Math.max(filter.size, filter.roles.length, filter.heroes.length));

/** A smaller combo keeps the positions and heroes chosen first. */
export const resized = (filter: ComboFilter, size: number): ComboFilter => ({
  ...filter,
  size,
  roles: filter.roles.slice(0, size),
  heroes: filter.heroes.slice(0, size),
  sort: sortsFor(size).includes(filter.sort) ? filter.sort : 'strength',
});

export const withLane = (filter: ComboFilter, lane: ComboLaneKey) =>
  grown({ ...filter, roles: comboLanes[lane].roles });

const toggled = (list: number[], item: number) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

export const withPosition = (filter: ComboFilter, position: number) =>
  grown({ ...filter, roles: toggled(filter.roles, position) });

export const withHero = (filter: ComboFilter, hero: number) =>
  grown({ ...filter, heroes: toggled(filter.heroes, hero).slice(0, 5) });
