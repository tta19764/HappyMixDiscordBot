import { describe, expect, it } from 'vitest';
import type { PlaceCard } from '@/api/generated';
import {
  dragged,
  googleMaps,
  googleSearch,
  labelWidth,
  marksOf,
  metres,
  namedMarks,
  onMap,
  pointAt,
  startView,
  tilesOf,
  viewOf,
  zoomed,
} from './map';
import { alreadyThere, everyPlace, nameFound, placesFor, starsText, usedGroups } from './rules';

const kharkiv = { latitude: 49.9935, longitude: 36.2304 };
const lviv = { latitude: 49.8419, longitude: 24.0316 };
const box = { width: 600, height: 400 };
const view = { ...kharkiv, zoom: 13 };

describe('the map', () => {
  it('takes the tile OpenStreetMap has for a point', () => {
    const { x, y } = onMap(kharkiv, view, box);
    expect([x, y]).toEqual([300, 200]);
    const under = tilesOf(view, box).find(
      (one) => one.left <= x && one.left + one.size > x && one.top <= y && one.top + one.size > y,
    );
    expect(under?.url).toBe('https://tile.openstreetmap.org/13/4920/2778.png');
  });

  it('is covered by its tiles without holes, also between two levels', () => {
    for (const zoom of [2, 4.5, 13.3, 18]) {
      const tiles = tilesOf({ ...kharkiv, zoom }, box);
      expect(Math.min(...tiles.map(({ left }) => left))).toBeLessThanOrEqual(0);
      expect(Math.max(...tiles.map(({ left, size }) => left + size))).toBeGreaterThanOrEqual(box.width);
      expect(tiles.length).toBeLessThan(40);
    }
  });

  it('finds the point under a pixel again', () => {
    const point = pointAt(40, 333, view, box);
    const back = onMap(point, view, box);
    expect(back.x).toBeCloseTo(40, 5);
    expect(back.y).toBeCloseTo(333, 5);
  });

  it('follows the finger and keeps the point under it while zooming', () => {
    const moved = onMap(kharkiv, dragged(view, 50, -30), box);
    expect(moved.x).toBeCloseTo(350, 4);
    expect(moved.y).toBeCloseTo(170, 4);
    const at = { x: 100, y: 90 };
    const point = pointAt(at.x, at.y, view, box);
    const after = onMap(point, zoomed(view, 15.4, box, at), box);
    expect(after.x).toBeCloseTo(100, 3);
    expect(after.y).toBeCloseTo(90, 3);
    expect(zoomed(view, 40, box).zoom).toBe(18);
  });

  it('goes around the world', () => {
    const fiji = { latitude: -17.7, longitude: 179.5, zoom: 6 };
    expect(dragged(fiji, -200, 0).longitude).toBeLessThan(-170);
    expect(onMap({ latitude: -17.7, longitude: -179.5 }, fiji, box).x).toBeGreaterThan(300);
    expect(onMap({ latitude: -17.7, longitude: -179.5 }, fiji, box).x).toBeLessThan(600);
  });

  it('shows all the places at once', () => {
    const all = viewOf([kharkiv, lviv], box);
    for (const place of [kharkiv, lviv]) {
      const { x, y } = onMap(place, all, box);
      expect(x > 20 && x < 580 && y > 20 && y < 380).toBe(true);
    }
    expect(viewOf([kharkiv], box).zoom).toBe(15);
    expect(viewOf([], box)).toEqual(startView);
  });

  it('joins marks that would cover each other', () => {
    const near = { latitude: 49.994, longitude: 36.2314 };
    expect(marksOf([kharkiv, near, lviv], { ...kharkiv, zoom: 12 }, box).map(({ places }) => places.length)).toEqual([
      2,
    ]);
    expect(marksOf([kharkiv, near], { ...kharkiv, zoom: 18 }, box)).toHaveLength(2);
  });

  it('names the marks that have room for it', () => {
    const at = (id: string, x: number, y: number) => ({ x, y, places: [{ ...kharkiv, id }] });
    const wide = () => 100;
    expect([...namedMarks([at('a', 100, 100), at('b', 180, 100), at('c', 300, 100)], wide)]).toEqual(['a', 'c']);
    // The open one is named before those around it.
    expect([...namedMarks([at('a', 100, 100), at('b', 180, 100)], wide, 'b')]).toEqual(['b']);
    // A name doesn't cover the mark under it, and several places at one mark have none.
    expect(namedMarks([at('a', 100, 100), at('b', 100, 150)], wide)).toEqual(new Set(['b']));
    const both = { x: 0, y: 0, places: [...at('a', 0, 0).places, ...at('b', 0, 0).places] };
    expect(namedMarks([both], wide).size).toBe(0);
    expect(labelWidth('Bar', 'Restaurant')).toBeLessThan(labelWidth('A very long name of a place'));
  });

  it('measures and links to Google Maps', () => {
    expect(metres(kharkiv, lviv) / 1000).toBeCloseTo(885, -2);
    expect(googleSearch(' Мені би, 74 & Co ')).toMatch(/\?api=1&query=%D0%9C[^ &]*%2C%2074%20%26%20Co$/);
    expect(googleSearch('https://maps.app.goo.gl/abc')).toBeNull();
    expect(googleSearch('49.5, 36.25')).toBeNull();
    expect(googleMaps(kharkiv)).toBe('https://www.google.com/maps/search/?api=1&query=49.993500%2C36.230400');
    const link = 'https://maps.app.goo.gl/abc';
    expect(googleMaps({ ...kharkiv, link })).toBe(link);
  });
});

describe('places', () => {
  const card = (id: string, more: Partial<PlaceCard>): PlaceCard => ({
    id,
    name: id,
    kind: 'cafe',
    price: 1,
    ...kharkiv,
    addedBy: '1',
    stars: 5,
    visits: [{ id: 'v', userId: '1', day: '2026-12-01', stars: 5, text: null, with: ['2'] }],
    link: null,
    canChange: false,
    canRemove: false,
    ...more,
  });
  const places = [
    card('Coffee', {}),
    card('Forest', { kind: 'nature', price: null, latitude: 50.1, visits: [] }),
    card('Bar', {
      kind: 'bar',
      price: 3,
      visits: [{ id: 'w', userId: '3', day: '2026-12-20', stars: 2, text: null, with: [] }],
    }),
  ];
  const names = (choice: Partial<typeof everyPlace>) =>
    placesFor(places, { ...everyPlace, ...choice }).map(({ name }) => name);

  it('are filtered, the last visited first', () => {
    expect(names({})).toEqual(['Bar', 'Coffee', 'Forest']);
    expect(names({ kind: 'nature' })).toEqual(['Forest']);
    expect(names({ kind: 'all-drinks' })).toEqual(['Bar']);
    expect(usedGroups(places).map(({ group, kinds }) => [group, ...kinds])).toEqual([
      ['food', 'cafe'],
      ['drinks', 'bar'],
      ['nature', 'nature'],
    ]);
    expect(names({ price: '3' })).toEqual(['Bar']);
    expect(names({ who: '2' })).toEqual(['Coffee']);
    expect(names({ text: ' cof ' })).toEqual(['Coffee']);
  });

  it('are recognized when someone adds one again', () => {
    expect(alreadyThere(places, { latitude: 49.99355, longitude: 36.2305 })?.name).toBe('Coffee');
    expect(alreadyThere(places, { latitude: 49.995, longitude: 36.2305 })).toBeUndefined();
  });

  it('have short names and stars', () => {
    expect(nameFound({ name: null, address: 'Sumska St 1, Kharkiv', ...kharkiv })).toBe('Sumska St 1');
    expect(nameFound({ name: null, address: '74, Sumska Street, Kharkiv', ...kharkiv })).toBe('Sumska Street, 74');
    expect(starsText(3.5)).toBe('★★★★☆');
  });
});
