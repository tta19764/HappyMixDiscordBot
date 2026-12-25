import type { ComboLane, ComboSort, MetaRank } from '@/api/generated';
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
export const comboLanes: Record<ComboLaneKey, { label: TextKey; roles: number[] }> = {
  any: { label: 'Cb_Lane_any', roles: [] },
  safe: { label: 'Cb_Lane_safe', roles: [1, 5] },
  off: { label: 'Cb_Lane_off', roles: [3, 4] },
  mid: { label: 'Cb_Lane_mid', roles: [2, 4] },
  cores: { label: 'Cb_Lane_cores', roles: [1, 2, 3] },
};
export const comboLaneKeys = Object.keys(comboLanes) as ComboLaneKey[];

export const comboSorts: Record<ComboSort, TextKey> = {
  strength: 'Cb_Sort_strength',
  synergy: 'Cb_Sort_synergy',
  lane: 'Cb_Sort_lane',
};
/** Only two heroes have a lane of their own. */
export const sortsFor = (size: number): ComboSort[] =>
  size === 2 ? ['strength', 'synergy', 'lane'] : ['strength', 'synergy'];

/** How a lane usually ends: its text, and the percent won, even and lost. */
export function laneResult({ won, lost }: ComboLane): [TextKey, number, number, number] {
  const [wins, losses] = [Math.round(won), Math.round(lost)];
  const key = won - lost >= 5 ? 'Cb_LaneGood' : lost - won >= 5 ? 'Cb_LaneBad' : 'Cb_LaneEven';
  return [key, wins, Math.max(0, 100 - wins - losses), losses];
}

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
