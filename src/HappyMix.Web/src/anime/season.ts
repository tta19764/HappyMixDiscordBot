import type { AnimeCard, AnimeEpisode, AnimeFormat, AnimeWatchlist } from '@/api/generated';
import { addDays } from '@/lib/dates';
import type { TextKey } from '@/lib/textKey';

/** The rules of the Anime pages, for the site and the app. Days are dates like 2026-12-26 in the viewer's time zone. */

/** Where the viewer is: times of episodes are theirs, not the server's. */
export function viewerZone(fallback: string) {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || fallback;
  } catch {
    return fallback;
  }
}

export const views = ['airing', 'finished', 'mine', 'all'] as const;
export type View = (typeof views)[number];
export const formats: AnimeFormat[] = ['series', 'shortSeries', 'film', 'special'];
export const orders = ['popular', 'soon', 'rating', 'name'] as const;
export type Order = (typeof orders)[number];
/** The orders of all that is announced. */
export const comingOrders = ['date', 'popular', 'name'] as const;
export type ComingOrder = (typeof comingOrders)[number];

export interface Choice {
  view: View;
  format: AnimeFormat | 'all';
  text: string;
}

/** How many titles show before "Show more". */
export const shownAtOnce = 40;

/** AniList's genres; it seldom adds one, and that shows as AniList writes it. */
const genres: Partial<Record<string, TextKey>> = {
  Action: 'Anime_Genre_Action',
  Adventure: 'Anime_Genre_Adventure',
  Comedy: 'Anime_Genre_Comedy',
  Drama: 'Anime_Genre_Drama',
  Ecchi: 'Anime_Genre_Ecchi',
  Fantasy: 'Anime_Genre_Fantasy',
  Horror: 'Anime_Genre_Horror',
  'Mahou Shoujo': 'Anime_Genre_MahouShoujo',
  Mecha: 'Anime_Genre_Mecha',
  Music: 'Anime_Genre_Music',
  Mystery: 'Anime_Genre_Mystery',
  Psychological: 'Anime_Genre_Psychological',
  Romance: 'Anime_Genre_Romance',
  'Sci-Fi': 'Anime_Genre_SciFi',
  'Slice of Life': 'Anime_Genre_SliceOfLife',
  Sports: 'Anime_Genre_Sports',
  Supernatural: 'Anime_Genre_Supernatural',
  Thriller: 'Anime_Genre_Thriller',
};

export const genresOf = (title: AnimeCard, t: (key: TextKey) => string) =>
  title.genres.map((genre) => {
    const key = genres[genre];
    return key ? t(key) : genre;
  });

/** The title in the viewer's language when somebody has translated it; the ones it had are then the other titles. */
export function inLanguage(title: AnimeCard, language: string): AnimeCard {
  const own = language === 'uk' ? title.titleUk : language === 'ru' ? title.titleRu : null;
  if (!own || own === title.title) return title;
  return { ...title, title: own, otherTitle: [title.title, title.otherTitle].filter(Boolean).join(' / ') };
}

const elsewhere = ['CN', 'TW', 'KR'];

/** Titles in the viewer's language. Chinese and Korean ones only when asked for, or when they are on one of the viewer's lists. */
export const forViewer = (
  titles: AnimeCard[],
  { language, foreign, lists }: { language: string; foreign: boolean; lists: AnimeWatchlist[] },
) =>
  titles
    .filter(
      (title) =>
        foreign || !title.country || !elsewhere.includes(title.country) || lists.some((list) => isOn(list, title)),
    )
    .map((title) => inLanguage(title, language));

export const isOn = (list: AnimeWatchlist, title: Pick<AnimeCard, 'id'>) => list.titles.includes(title.id);

export function choose(titles: AnimeCard[], { view, format, text }: Choice, lists: AnimeWatchlist[] = []) {
  const wanted = text.trim().toLocaleLowerCase();
  return titles.filter(
    (title) =>
      (view === 'all' ||
        (view === 'mine'
          ? lists.some((list) => isOn(list, title))
          : (title.state === 'finished') === (view === 'finished'))) &&
      (format === 'all' || title.format === format) &&
      (!wanted || [title.title, title.otherTitle].some((name) => name?.toLocaleLowerCase().includes(wanted))),
  );
}

/** The most popular come first from the server; what a title doesn't have puts it last. */
export function inOrder(titles: AnimeCard[], order: Order) {
  if (order === 'popular') return titles;
  const last = '9999';
  return [...titles].sort((one, other) =>
    order === 'soon'
      ? (one.next?.at ?? last).localeCompare(other.next?.at ?? last)
      : order === 'rating'
        ? (other.rating ?? 0) - (one.rating ?? 0)
        : one.title.localeCompare(other.title),
  );
}

/** What is known about how many episodes are out; "unknown" says plainly that nobody told. */
export function episodesOf({ out, total, state }: AnimeCard) {
  if (state === 'coming') return total === null ? 'noTotal' : 'total';
  if (out === null) return total === null ? 'unknown' : 'outUnknown';
  return total === null ? 'out' : 'outOfTotal';
}

export interface Slot {
  episode: AnimeEpisode;
  title: AnimeCard;
  /** It has aired already. */
  aired: boolean;
}

/** Seven days from today with their episodes by time. */
export function week(
  { episodes, titles }: { episodes: AnimeEpisode[]; titles: AnimeCard[] },
  dateOf: (at: string | Date) => string,
  now = new Date(),
) {
  const today = dateOf(now);
  const known = new Map(titles.map((title) => [title.id, title]));
  const days = new Map<string, Slot[]>(Array.from({ length: 7 }, (_, index) => [addDays(today, index), []]));
  for (const episode of [...episodes].sort((one, other) => Date.parse(one.at) - Date.parse(other.at))) {
    const title = known.get(episode.animeId);
    if (title) days.get(dateOf(episode.at))?.push({ episode, title, aired: Date.parse(episode.at) <= now.getTime() });
  }
  return [...days].map(([day, slots]) => ({ day, slots }));
}

/** When a title starts, as exactly as it is known: a time, a day, a month, a year, or nothing. */
export interface Premiere {
  /** The moment of the first episode. */
  at?: string;
  /** 2027-01-10. From the moment when it is known, or else the day in Japan. */
  day?: string;
  /** 2027-01. */
  month?: string;
  year?: number;
}

const two = (value: number) => String(value).padStart(2, '0');

export function premiere({ next, starts }: AnimeCard, dateOf: (at: string) => string): Premiere {
  if (next?.number === 1) {
    const day = dateOf(next.at);
    return { at: next.at, day, month: day.slice(0, 7), year: Number(day.slice(0, 4)) };
  }
  if (!starts) return {};
  const { year } = starts;
  if (!starts.month) return { year };
  const month = `${year}-${two(starts.month)}`;
  return starts.day ? { day: `${month}-${two(starts.day)}`, month, year } : { month, year };
}

/** The year to write after a date; empty for this one. */
export const otherYear = ({ year }: Premiere, now = new Date()) =>
  year === undefined || year === now.getFullYear() ? '' : ` ${year}`;

export interface PremiereGroup {
  /** A month (2027-01), a year (2027), "started" for what is out before its season, "unknown", or "" for one list of all. */
  key: string;
  items: { title: AnimeCard; premiere: Premiere }[];
}

/** What comes by its dates: months in order, in each the titles without a day last; after a year's months what has only the year, and at the end what has no date. */
export function premieres(titles: AnimeCard[], dateOf: (at: string) => string): PremiereGroup[] {
  const groups = new Map<string, PremiereGroup['items']>();
  const items = titles
    .map((title) => ({ title, premiere: premiere(title, dateOf) }))
    .map((item) => ({
      ...item,
      sort: [item.premiere.day ?? `${item.premiere.month}-99`, item.premiere.at ?? '9'].join(' '),
    }))
    .sort((one, other) => one.sort.localeCompare(other.sort));
  for (const { title, premiere } of items) {
    const key = title.state === 'coming' ? (premiere.month ?? premiere.year?.toString() ?? 'unknown') : 'started';
    groups.set(key, [...(groups.get(key) ?? []), { title, premiere }]);
  }
  const place = (key: string) =>
    key === 'started' ? '0' : key === 'unknown' ? '9999' : key.length === 4 ? `${key}-99` : key;
  return [...groups]
    .map(([key, items]) => ({ key, items }))
    .sort((one, other) => place(one.key).localeCompare(place(other.key)));
}

/** The years in which something is known to start, and whether something has no date. */
export function times(titles: AnimeCard[], dateOf: (at: string) => string) {
  const years = new Set(titles.map((title) => premiere(title, dateOf).year?.toString() ?? 'unknown'));
  return [...years].sort();
}

/** What comes in a year ("2027"), without a date ("unknown") or at "all" times: by date in groups, or in one list. */
export function coming(
  titles: AnimeCard[],
  { time, order }: { time: string; order: ComingOrder },
  dateOf: (at: string) => string,
): PremiereGroup[] {
  const chosen = titles.filter(
    (title) => time === 'all' || (premiere(title, dateOf).year?.toString() ?? 'unknown') === time,
  );
  if (order === 'date') return premieres(chosen, dateOf);
  const items = inOrder(chosen, order).map((title) => ({ title, premiere: premiere(title, dateOf) }));
  return items.length > 0 ? [{ key: '', items }] : [];
}

/** The groups with as many titles as show at first; "count" is how many a group has in all. */
export function firstOf(groups: PremiereGroup[], most: number) {
  let left = most;
  return groups.flatMap((group) => {
    const items = group.items.slice(0, Math.max(0, left));
    left -= items.length;
    return items.length > 0 ? [{ ...group, items, count: group.items.length }] : [];
  });
}
