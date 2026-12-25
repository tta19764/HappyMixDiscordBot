import { expect, test } from 'vitest';
import type { MemberCardLayout } from '@/api/generated';
import { behindWords, busiest, centred, fromOlder, layoutFor, nudge, suggest, withLayout, zoomed } from './layout';

const picture = { width: 600, height: 300 };
const spot = { x: 0.5, y: 0.4, zoom: 1 };
const layout: MemberCardLayout = { rest: 'part', top: spot, under: spot, height: 50, dark: 75 };

test('a picture always covers its frame, with the chosen point as near to the middle as it can be', () => {
  // As wide as the frame needs: only its height can move.
  expect(centred(picture, { width: 600, height: 100 }, spot)).toEqual({ left: 0, top: -70, width: 600, height: 300 });
  expect(centred(picture, { width: 100, height: 300 }, { ...spot, x: 0.1 })).toMatchObject({ left: -10, top: 0 });
  // Near an edge the frame would be empty, so it stops there.
  expect(centred(picture, { width: 100, height: 300 }, { ...spot, x: 0 })).toMatchObject({ left: 0 });
  expect(centred(picture, { width: 100, height: 300 }, { ...spot, x: 1 })).toMatchObject({ left: -500 });
});

test('dragging follows the finger and answers at once after an edge', () => {
  const frame = { width: 300, height: 300 };
  expect(nudge(picture, frame, spot, -60, 40)).toEqual({ x: 0.6, y: 0.4, zoom: 1 });
  const edge = nudge(picture, frame, spot, -5000, 0);
  expect(edge.x).toBe(0.75);
  expect(nudge(picture, frame, edge, 60, 0).x).toBeCloseTo(0.65);
  // A point chosen for another shape counts from what shows here.
  expect(nudge(picture, frame, { ...spot, x: 0 }, -60, 0).x).toBeCloseTo(0.35);
  expect(zoomed(spot, 10).zoom).toBe(4);
  expect(zoomed(spot, 0.1).zoom).toBe(1);
});

test('the big profile follows the mini profile until it has its own', () => {
  const card = { full: true, place: null, layout, wide: null };
  expect(layoutFor(card, 'mini')).toBe(layout);
  expect(layoutFor(card, 'wide')).toEqual({ ...layout, height: 33 });
  const own: MemberCardLayout = { ...layout, rest: 'none' };
  expect(behindWords({ ...card, wide: own }, 'wide')).toBe(false);
  expect(behindWords({ ...card, wide: own }, 'mini')).toBe(true);
  expect(layoutFor({ ...card, layout: null }, 'wide')).toBeNull();
  expect(behindWords({ ...card, layout: null }, 'mini')).toBe(true);
});

test('older choices go on from the same part of the picture, and older apps get something near', () => {
  const older = fromOlder({ full: false, place: { x: 0.5, y: 0, zoom: 1 } }, picture);
  expect(older.rest).toBe('none');
  // The upper two thirds show in a frame three times as wide as it is tall.
  expect(older.top.y).toBeCloseTo(1 / 3);
  expect(fromOlder({ full: true, place: null }).rest).toBe('whole');

  const next = withLayout({ full: false, place: null }, 'mini', { ...layout, top: { ...spot, zoom: 4 } }, layout);
  expect(next).toMatchObject({ full: true, place: { x: 0.5, y: 0.4, zoom: 3 } });
  expect(next).not.toHaveProperty('wide');
  expect(withLayout({}, 'wide', { ...layout, dark: 50 }, layout)).toMatchObject({ layout, wide: { dark: 50 } });
});

test('a new picture starts at its busiest part and keeps the other choices', () => {
  const [width, height] = [60, 30];
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 5; y < 17; y++)
    for (let x = 36; x < 48; x++) if ((x + y) % 2) pixels.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4);
  const point = busiest(pixels, width, height);
  expect(point.x).toBeCloseTo(0.7, 1);
  expect(point.y).toBeCloseTo(0.37, 1);
  expect(busiest(new Uint8ClampedArray(width * height * 4), width, height)).toEqual({ x: 0.5, y: 0.5 });

  expect(suggest(point, picture)).toMatchObject({ rest: 'part', top: { ...point, zoom: 1 } });
  // One made for the whole mini profile fills it, whatever was chosen before, and starts from its top.
  const tall = { width: 440, height: 902 };
  expect(suggest(point, tall, layout)).toMatchObject({ rest: 'whole', top: { y: 0 } });
  expect(suggest(point, picture, { ...layout, rest: 'blur', dark: 60 })).toMatchObject({ rest: 'blur', dark: 60 });
});
