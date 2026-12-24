import type { ClipView, GetClipsData } from '@/api/generated';

export type ClipSearch = Omit<NonNullable<GetClipsData['query']>, 'page'>;

/** The filters of the clips, as they stand in the address. */
export interface ClipChoice {
  game?: string;
  /** The member who posted them. */
  by?: string;
  from?: string;
  to?: string;
  oldest?: 1;
  /** The clip that is open. */
  clip?: string;
}

/** The end of the address of each list. */
export const views = {
  all: undefined,
  favorites: 'favorites',
  mine: 'mine',
  myFavorites: 'my-favorites',
} as const satisfies Record<ClipView, string | undefined>;

export const viewOf = (tab: string | undefined) =>
  (Object.keys(views) as ClipView[]).find((view) => views[view] === tab) ?? 'all';

const date = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);
const word = (value: unknown) => {
  const text = value === undefined ? '' : String(value);
  return /^[\w-]{1,60}$/.test(text) ? text : undefined;
};

export function readChoice(search: Record<string, unknown>): ClipChoice {
  const by = String(search.by ?? '');
  const [from, to] = [date(search.from), date(search.to)];
  // Days given backwards are turned around.
  const back = from !== undefined && to !== undefined && from > to;
  return {
    game: word(search.game),
    by: /^\d{1,20}$/.test(by) ? by : undefined,
    from: back ? to : from,
    to: back ? from : to,
    oldest: search.oldest ? 1 : undefined,
    clip: word(search.clip),
  };
}

export const searchOf = (view: ClipView, { game, by, from, to, oldest }: ClipChoice): ClipSearch => ({
  view,
  game,
  author: by,
  from,
  to,
  oldest: oldest ? true : undefined,
});

export const isNarrowed = ({ game, by, from, to }: ClipChoice) => Boolean(game || by || from || to);

export const periods = { week: 7, month: 30, year: 365 } as const;
export type Period = keyof typeof periods | 'any' | 'days';

/** The first day of a period that ends today (2026-12-24). */
export function startOf(period: keyof typeof periods, today: string) {
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - periods[period] + 1);
  return day.toISOString().slice(0, 10);
}

export function periodOf({ from, to }: ClipChoice, today: string): Period {
  if (!from && !to) return 'any';
  if (to) return 'days';
  return (Object.keys(periods) as (keyof typeof periods)[]).find((period) => startOf(period, today) === from) ?? 'days';
}

/** 65 seconds as 1:05. */
export function clock(seconds: number) {
  const whole = Math.round(seconds);
  const [hours, minutes, rest] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  const two = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}
