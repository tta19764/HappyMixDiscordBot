import { expect, test } from 'vitest';
import { dragged, kept, most, placed, roughly, seenFrom, showing, whole, zoomed } from './view';

test('the map always fills its frame', () => {
  expect(kept({ zoom: 0.3, x: 0.9, y: 0.1 })).toEqual(whole);
  expect(kept({ zoom: 2, x: 0, y: 1 })).toEqual({ zoom: 2, x: 0.25, y: 0.75 });
  expect(kept({ zoom: 99, x: 0.5, y: 0.5 }).zoom).toBe(most);
});

test('zooming keeps what is under the pointer there', () => {
  const at = { x: 0.7, y: 0.4 };
  const under = (view: typeof whole) => ({
    x: view.x + (at.x - 0.5) / view.zoom,
    y: view.y + (at.y - 0.5) / view.zoom,
  });
  const near = zoomed(whole, 2, at);
  const nearer = zoomed(near, 3.5, at);
  for (const view of [near, nearer]) {
    expect(under(view).x).toBeCloseTo(at.x);
    expect(under(view).y).toBeCloseTo(at.y);
  }
  expect(zoomed(nearer, 1, at)).toEqual(whole);
});

test('dragging goes to the edge and no further', () => {
  const view = { zoom: 2, x: 0.5, y: 0.5 };
  expect(dragged(view, 0.2, 0)).toEqual({ zoom: 2, x: 0.4, y: 0.5 });
  expect(dragged(view, -5, 5)).toEqual({ zoom: 2, x: 0.75, y: 0.25 });
});

test('a place is shown closer, unless it is seen already', () => {
  const place = [
    { x: 0.1, y: 0.1 },
    { x: 0.2, y: 0.1 },
    { x: 0.2, y: 0.2 },
  ];
  const near = showing(whole, place);
  expect(near.zoom).toBeGreaterThan(2);
  expect(showing(near, place)).toBe(near);
  expect(showing({ zoom: 4, x: 0.8, y: 0.8 }, place)).toEqual(near);
  expect(showing(whole, [])).toBe(whole);
  // One as big as the map needs no zoom.
  expect(
    showing(whole, [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ]).zoom,
  ).toBe(1);
});

test('names are placed for a zoom that is never more than the real one', () => {
  expect(roughly(1)).toBe(1);
  expect(roughly(1.25)).toBeCloseTo(1.25);
  for (const zoom of [1.1, 1.9, 3.3, 5]) expect(roughly(zoom)).toBeLessThanOrEqual(zoom + 1e-9);
});

test('the frame shows the middle of what is looked at', () => {
  expect(placed(whole)).toEqual({ left: 0, top: 0 });
  expect(placed({ zoom: 2, x: 0.75, y: 0.25 })).toEqual({ left: -1, top: 0 });
  expect(seenFrom(2, -1, 0)).toEqual({ zoom: 2, x: 0.75, y: 0.25 });
});
