import type { InventoryGame, ItemOrder, ItemState, PriceSource } from '@/api/generated';

export const games = ['cs2', 'dota2'] as const satisfies InventoryGame[];
export const gameNames: Record<InventoryGame, string> = { cs2: 'Counter-Strike 2', dota2: 'Dota 2' };
export const states = ['all', 'sellable', 'priced', 'unpriced', 'unsellable'] as const satisfies ItemState[];
export const orders = ['value', 'price', 'count', 'name', 'cheap'] as const satisfies ItemOrder[];

/** What a list of items is narrowed to. Defaults are left out. */
export interface ItemChoice {
  /** Not in the address: each game has a tab. */
  game?: InventoryGame;
  q?: string;
  show?: ItemState;
  min?: number;
  sort?: ItemOrder;
  /** Steam's tags, as Category:Value with commas between. */
  tags?: string;
  /** Steam's prices when left out. */
  prices?: PriceSource;
}

const oneOf = <Value extends string>(values: readonly Value[], value: unknown) =>
  values.find((known) => known === value);

export function readChoice(search: Record<string, unknown>): ItemChoice {
  const show = oneOf(states, search.show);
  const sort = oneOf(orders, search.sort);
  const min = Number(search.min);
  return {
    // A name of digits only comes as a number.
    q: search.q === undefined || search.q === '' ? undefined : String(search.q).slice(0, 100),
    show: show === 'all' ? undefined : show,
    min: min > 0 && min < 1e9 ? min : undefined,
    sort: sort === 'value' ? undefined : sort,
    tags: typeof search.tags === 'string' && search.tags ? search.tags : undefined,
    prices: search.prices === 'csFloat' ? 'csFloat' : undefined,
  };
}

export const tagsOf = ({ tags }: ItemChoice) => tags?.split(',') ?? [];

/** The choice with one tag added or taken away. Tags belong to a game, so another game starts anew. */
export function toggleTag(choice: ItemChoice, game: InventoryGame, tag: string): ItemChoice {
  const picked = choice.game === game ? tagsOf(choice) : [];
  const next = picked.includes(tag) ? picked.filter((item) => item !== tag) : [...picked, tag];
  return { ...choice, game, tags: next.join(',') || undefined };
}

export const isNarrowed = ({ q, show, min, tags }: ItemChoice) => Boolean(q || show || min || tags);

/** Tidy lines around the values, so that small changes of a large value stay visible. */
export function axis(values: number[]) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A value that never changed gets some room around it.
  const range = high - low || Math.max(high * 0.1, 1);
  const power = 10 ** Math.floor(Math.log10(range / 3));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((next) => next * 3 >= range) ?? range;
  const from = Math.max(0, Math.floor(low / step) * step);
  const lines = Math.max(1, Math.ceil((high - from) / step - 1e-9));
  return { from, to: from + lines * step, marks: Array.from({ length: lines + 1 }, (_, line) => from + line * step) };
}

/** The filters each game's items are told apart by first: the first with pictures, the others as one row each. */
export const mainFilters: Record<InventoryGame, string[]> = {
  cs2: ['Type', 'Exterior', 'Rarity'],
  dota2: ['Hero', 'Rarity'],
};
