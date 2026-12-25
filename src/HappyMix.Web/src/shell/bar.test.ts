import { describe, expect, it } from 'vitest';
import { barPages, chosenPages, outsideBar, putInBar, usualBar } from './bar';
import { areasFor } from './nav';

const areas = areasFor('100', false, false);
const pages = barPages('100', areas);
const keys = (chosen: string[]) => chosenPages(chosen, pages).map((page) => page.key);

describe('the bar at the bottom of a phone', () => {
  it('has the usual pages until someone chooses', () => expect(keys([])).toEqual(usualBar));

  it('keeps the chosen order', () =>
    expect(keys(['me/accounts', 'events', 'clips', 'votes'])).toEqual(['me/accounts', 'events', 'clips', 'votes']));

  it('fills the place of a page that is not open to this person', () =>
    expect(keys(['logs', 'events', 'games', 'gone'])).toEqual(['events', 'games', 'esports', 'groups']));

  it('swaps two pages of the bar', () => {
    expect(putInBar(usualBar, 0, 'me')).toEqual(['me', 'esports', 'groups', 'games']);
    expect(putInBar(usualBar, 1, 'events')).toEqual(['games', 'events', 'groups', 'me']);
  });

  it('leaves the other pages under More', () => {
    const rest = outsideBar(areas, chosenPages([], pages)).flatMap((area) => area.pages);
    expect(rest).toHaveLength(pages.length - 4);
    expect(outsideBar(areas, chosenPages([], pages)).some((area) => area.key === 'groups')).toBe(false);
  });
});
