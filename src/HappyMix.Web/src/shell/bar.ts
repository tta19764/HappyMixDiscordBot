import type { TextKey } from '@/lib/textKey';
import { type Area, homeHref, type Page } from './nav';

/** How many pages the bar at the bottom of a phone has between Home and More. */
export const barSize = 4;

/** The pages of someone who hasn't chosen. */
export const usualBar = ['games', 'esports', 'groups', 'me'];

export interface BarPage extends Page {
  /** The end of its address, like "groups" or "me/accounts". */
  key: string;
  /** What fits under its icon. */
  short: TextKey;
}

/** The pages that can be in the bar: all of the menu but Home, which is always there. */
export const barPages = (server: string, areas: Area[]): BarPage[] =>
  areas
    .filter((area) => area.key !== 'home')
    .flatMap((area) => area.pages)
    .map((page) => {
      const key = page.href.slice(homeHref(server).length + 1);
      return { ...page, key, short: key === 'games' ? 'Area_Games' : page.label };
    });

/** The chosen pages; the usual ones take the places of those this person can't open any more. */
export function chosenPages(chosen: string[], pages: BarPage[]): BarPage[] {
  const keys = new Set([...chosen, ...usualBar, ...pages.map((page) => page.key)]);
  return [...keys].flatMap((key) => pages.find((page) => page.key === key) ?? []).slice(0, barSize);
}

/** Puts a page in a place; one that is in the bar already changes places with it. */
export function putInBar(bar: string[], place: number, key: string): string[] {
  const from = bar.indexOf(key);
  return bar.map((old, at) => (at === place ? key : at === from ? (bar[place] ?? old) : old));
}

/** The areas of the menu without the pages that are in the bar. */
export const outsideBar = (areas: Area[], bar: Page[]): Area[] =>
  areas
    .map((area) => ({ ...area, pages: area.pages.filter(({ href }) => !bar.some((page) => page.href === href)) }))
    .filter((area) => area.key !== 'home' && area.pages.length > 0);
