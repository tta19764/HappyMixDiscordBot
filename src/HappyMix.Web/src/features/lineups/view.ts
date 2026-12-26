import type { ShapePoint } from '@/api/generated';

/** What is seen of a map: how much bigger it is, and the point of it in the middle, as parts of its width and height. */
export interface View extends ShapePoint {
  zoom: number;
}

export const whole: View = { zoom: 1, x: 0.5, y: 0.5 };
export const most = 5;

const between = (value: number, least: number, highest: number) => Math.min(highest, Math.max(least, value));

/** The nearest view that shows nothing beside the map. */
export function kept({ zoom, x, y }: View): View {
  'worklet';
  const wanted = Math.min(most, Math.max(1, zoom));
  const half = 0.5 / wanted;
  return {
    zoom: wanted,
    x: Math.min(1 - half, Math.max(half, x)),
    y: Math.min(1 - half, Math.max(half, y)),
  };
}

/** Bigger or smaller, with what is at a point of the frame staying there. */
export function zoomed(view: View, zoom: number, at: ShapePoint = { x: 0.5, y: 0.5 }): View {
  'worklet';
  const wanted = Math.min(most, Math.max(1, zoom));
  return kept({
    zoom: wanted,
    x: view.x + (at.x - 0.5) * (1 / view.zoom - 1 / wanted),
    y: view.y + (at.y - 0.5) * (1 / view.zoom - 1 / wanted),
  });
}

/** Dragged by parts of the frame. */
export function dragged(view: View, x: number, y: number): View {
  'worklet';
  return kept({ zoom: view.zoom, x: view.x - x / view.zoom, y: view.y - y / view.zoom });
}

const box = (points: ShapePoint[]) => {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

/**
 * Where to look to see these points: near them, with what is around them too. When somebody has zoomed in and sees all
 * of them already, the map stays where it is.
 */
export function showing(view: View, points: ShapePoint[]): View {
  if (points.length === 0) return view;
  const { left, right, top, bottom } = box(points);
  const half = 0.5 / view.zoom;
  const seen = left >= view.x - half && right <= view.x + half && top >= view.y - half && bottom <= view.y + half;
  if (view.zoom > 1.3 && seen) return view;
  return kept({
    zoom: between(0.5 / Math.max(right - left, bottom - top, 0.01), 1, 2.6),
    x: (left + right) / 2,
    y: (top + bottom) / 2,
  });
}

/** The same zoom for close ones, so names don't jump around with every small change; names that fit there fit now too. */
export function roughly(zoom: number) {
  'worklet';
  return 1.25 ** Math.floor(Math.log(Math.max(1, zoom)) / Math.log(1.25) + 1e-6);
}

/** Where the map stands in its frame, as parts of the frame. */
export function placed({ zoom, x, y }: View) {
  'worklet';
  return { left: 0.5 - x * zoom, top: 0.5 - y * zoom };
}

/** What is seen when the map stands there; the other way round of `placed`. */
export function seenFrom(zoom: number, left: number, top: number): View {
  'worklet';
  return { zoom, x: (0.5 - left) / zoom, y: (0.5 - top) / zoom };
}
