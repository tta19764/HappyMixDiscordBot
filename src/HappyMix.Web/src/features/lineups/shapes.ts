import type { LineupPosition, ShapePoint } from '@/api/generated';

/** As the server allows. */
export const mostPoints = 64;

/** The points for an SVG polygon in a box of 100 by 100. */
export const polygon = (points: ShapePoint[]) =>
  points.map(({ x, y }) => `${Number((x * 100).toFixed(2))},${Number((y * 100).toFixed(2))}`).join(' ');

export const middle = (points: ShapePoint[]): ShapePoint => ({
  x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
  y: points.reduce((sum, { y }) => sum + y, 0) / points.length,
});

const size = (points: ShapePoint[]) => {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
};

export function inside(points: ShapePoint[], { x, y }: ShapePoint) {
  let within = false;
  points.forEach((one, index) => {
    const other = points.at(index - 1) ?? one;
    if (one.y > y !== other.y > y && x < ((other.x - one.x) * (y - one.y)) / (other.y - one.y) + one.x)
      within = !within;
  });
  return within;
}

/** The spot at a point; of several over each other, the smallest. */
export const spotAt = (positions: LineupPosition[], point: ShapePoint) =>
  positions
    .filter(({ shape }) => shape.length > 2 && inside(shape, point))
    .toSorted((one, other) => size(one.shape) - size(other.shape))[0];

export const rectangle = (from: ShapePoint, to: ShapePoint): ShapePoint[] => [
  from,
  { x: to.x, y: from.y },
  to,
  { x: from.x, y: to.y },
];
