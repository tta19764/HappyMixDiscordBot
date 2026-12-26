import type { ModRow, ModsAdded, ModsPage } from '@/api/generated';
import type { useText } from '@/lib/useText';

export const modParts = [['barotrauma', 'mods']];
export const workshop = (id: string) => `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`;
export const makeCollection = 'https://steamcommunity.com/workshop/editcollection/?appid=602960';
export const authorPage = (steamId: string) => `https://steamcommunity.com/profiles/${steamId}`;

type Text = ReturnType<typeof useText>;

export type Show = 'all' | 'mine' | 'others' | 'against';
export const shows: Show[] = ['all', 'mine', 'others', 'against'];

export interface ModFilter {
  show: Show;
  find: string;
  /** Only what this person is missing. */
  person?: string;
}
export const everything: ModFilter = { show: 'all', find: '' };
export const isFiltered = ({ show, find, person }: ModFilter) => show !== 'all' || find.trim() !== '' || !!person;

const lacks = (mod: ModRow, person: string) => !mod.owners.includes(person);

export function shownMods({ mods, me, people }: ModsPage, { show, find, person }: ModFilter) {
  const words = find.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return mods.filter((mod) => {
    const text = [mod.title, mod.author, mod.id, ...mod.tags].join(' ').toLocaleLowerCase();
    return (
      words.every((word) => text.includes(word)) &&
      (!person || lacks(mod, person)) &&
      (show !== 'mine' || lacks(mod, me)) &&
      (show !== 'others' || people.some((one) => lacks(mod, one))) &&
      (show !== 'against' || mod.against.length > 0)
    );
  });
}

/** How many mods each person is missing: those who are nearly ready first. */
export const readiness = ({ mods, people }: ModsPage) =>
  people
    .map((id) => ({ id, missing: mods.filter((mod) => lacks(mod, id)).length }))
    .sort((one, other) => one.missing - other.missing);

/** The Workshop's numbers in the game's config_player.xml or in a list it saved. */
export function idsInFile(text: string) {
  const found = text.matchAll(/<Workshop\b[^>]*?\bid\s*=\s*"(\d{6,20})"|WorkshopMods[\\/]Installed[\\/](\d{6,20})\b/gi);
  return [...new Set([...found].map((match) => (match[1] ?? match[2]) as string))];
}

/** What such a file says about the mods of the list. */
export function compared({ mods }: ModsPage, ids: string[]) {
  const all = mods.map(({ id }) => id);
  return { have: all.filter((id) => ids.includes(id)), haveNot: all.filter((id) => !ids.includes(id)) };
}

const change = (page: ModsPage, id: string, next: (mod: ModRow) => Partial<ModRow>): ModsPage => ({
  ...page,
  mods: page.mods.map((mod) => (mod.id === id ? { ...mod, ...next(mod) } : mod)),
});
const without = (people: string[], one: string) => people.filter((person) => person !== one);

export const withVote = (id: string, vote: boolean | null) => (page: ModsPage) =>
  change(page, id, (mod) => ({
    for: vote === true ? [...without(mod.for, page.me), page.me] : without(mod.for, page.me),
    against: vote === false ? [...without(mod.against, page.me), page.me] : without(mod.against, page.me),
  }));

export const withOwned = (have: string[], haveNot: string[]) => (page: ModsPage) => ({
  ...page,
  mods: page.mods.map((mod) =>
    have.includes(mod.id)
      ? { ...mod, owners: [...without(mod.owners, page.me), page.me] }
      : haveNot.includes(mod.id)
        ? { ...mod, owners: without(mod.owners, page.me) }
        : mod,
  ),
});

export const inOrder = (ids: string[]) => (page: ModsPage) => ({
  ...page,
  mods: ids.flatMap((id) => page.mods.find((mod) => mod.id === id) ?? []),
});

export const withoutMod = (id: string) => (page: ModsPage) => ({
  ...page,
  mods: page.mods.filter((mod) => mod.id !== id),
});

export function moved(ids: string[], from: number, to: number) {
  const next = ids.filter((_, index) => index !== from);
  next.splice(to, 0, ids[from] as string);
  return next;
}

/** 140241 → 137 KB. */
export function sizeText(t: Text, bytes: number, number: (value: number) => string) {
  const kilobytes = bytes / 1024;
  if (kilobytes < 1000) return t('Baro_SizeKb', number(Math.max(1, Math.round(kilobytes))));
  const megabytes = kilobytes / 1024;
  const short = (value: number) => number(value < 10 ? Math.round(value * 10) / 10 : Math.round(value));
  return megabytes < 1000 ? t('Baro_SizeMb', short(megabytes)) : t('Baro_SizeGb', short(megabytes / 1024));
}

export const totalSize = (mods: ModRow[]) => mods.reduce((sum, { size }) => sum + size, 0);

/** What came of adding, in one line. */
export const addedText = (t: Text, { added, already, wrong, left }: ModsAdded) =>
  [
    t('Baro_ModAdded', added),
    already > 0 && t('Baro_ModAlready', already),
    wrong > 0 && t('Baro_ModWrong', wrong),
    left > 0 && t('Baro_ModLeft', left),
  ]
    .filter(Boolean)
    .join(' · ');
