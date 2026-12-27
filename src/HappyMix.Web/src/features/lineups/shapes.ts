import type { Lineup, LineupMap, LineupPosition, MapZone, ShapePoint } from '@/api/generated';

/** As the server allows. */
export const mostPoints = 64;

/** The points for an SVG polygon in a box of 100 by 100. */
export const polygon = (points: ShapePoint[]) =>
  points.map(({ x, y }) => `${Number((x * 100).toFixed(2))},${Number((y * 100).toFixed(2))}`).join(' ');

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

const toSide = (point: ShapePoint, one: ShapePoint, other: ShapePoint) => {
  const [x, y] = [other.x - one.x, other.y - one.y];
  const along = ((point.x - one.x) * x + (point.y - one.y) * y) / (x * x + y * y || 1);
  const at = Math.min(1, Math.max(0, along));
  return Math.hypot(point.x - one.x - at * x, point.y - one.y - at * y);
};

const known = new WeakMap<ShapePoint[], ShapePoint[]>();
/** Points across each way that are tried; an odd number has the middle too. */
const tries = 13;

/** Points inside a shape, the ones far from its sides and near its middle first. */
function room(points: ShapePoint[]): ShapePoint[] {
  const before = known.get(points);
  if (before) return before;
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const found = Array.from({ length: tries * tries }, (_, index) => ({
    x: left + (((index % tries) + 0.5) / tries) * width,
    y: top + ((Math.floor(index / tries) + 0.5) / tries) * height,
  }))
    .filter((point) => inside(points, point))
    .map((point) => ({
      point,
      far:
        Math.min(...points.map((one, index) => toSide(point, one, points.at(index - 1) ?? one))) -
        Math.hypot(point.x - left - width / 2, point.y - top - height / 2) / 10,
    }))
    .toSorted((one, other) => other.far - one.far)
    .map(({ point }) => point);
  known.set(points, found);
  return found;
}

/** A point well inside, which is inside of bent shapes too. */
export const middle = (points: ShapePoint[]): ShapePoint =>
  (points.length > 2 ? room(points)[0] : undefined) ?? {
    x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
    y: points.reduce((sum, { y }) => sum + y, 0) / points.length,
  };

/** The spot at a point; of several over each other, the smallest. */
export const spotAt = (positions: LineupPosition[], point: ShapePoint) =>
  positions
    .filter(({ shape }) => shape.length > 2 && inside(shape, point))
    .toSorted((one, other) => size(one.shape) - size(other.shape))[0];

/** Big shapes first, so the small ones are drawn over them. */
export const layered = <T extends { shape: ShapePoint[] }>(spots: T[]) =>
  spots.filter(({ shape }) => shape.length > 2).toSorted((one, other) => size(other.shape) - size(one.shape));

export interface Named {
  name: string;
  label: string;
  shape: ShapePoint[];
}

/** How big a name is drawn, in pixels. */
interface NameSize {
  letter: number;
  around: number;
  height: number;
}

/**
 * Where names go on a map of this many pixels. All of `held` are placed; of the others only the ones that fit without
 * covering another name, `first` and the bigger spots before the rest. Zooming in makes room for more.
 */
export function placeNames<T extends Named>(
  held: T[],
  others: T[],
  map: { width: number; height: number },
  size: { held: NameSize; other: NameSize },
  first?: string,
) {
  const taken: { x: number; y: number; width: number; height: number }[] = [];
  const free = (box: (typeof taken)[number]) =>
    taken.every(
      (other) =>
        Math.abs(box.x - other.x) * 2 >= box.width + other.width ||
        Math.abs(box.y - other.y) * 2 >= box.height + other.height,
    );
  const placed: (T & ShapePoint)[] = [];
  const put = (spot: T, { letter, around, height }: NameSize, always: boolean) => {
    const width = spot.label.length * letter + around;
    const across = Math.max(...spot.shape.map(({ x }) => x)) - Math.min(...spot.shape.map(({ x }) => x));
    if (!always && width > across * map.width + 28) return;
    const boxes = [middle(spot.shape), ...room(spot.shape)].map(({ x, y }) => ({
      x: Math.min(Math.max(x * map.width, width / 2), Math.max(map.width - width / 2, width / 2)),
      y: y * map.height,
      width,
      height,
    }));
    const box = boxes.find(free) ?? (always ? boxes[0] : undefined);
    if (!box) return;
    taken.push(box);
    placed.push({ ...spot, x: box.x / map.width, y: box.y / map.height });
  };
  for (const spot of layered(held)) put(spot, size.held, true);
  const rest = layered(others).filter(({ name }) => !held.some((spot) => spot.name === name));
  for (const spot of rest.filter(({ name }) => name === first)) put(spot, size.other, true);
  for (const spot of rest.filter(({ name }) => name !== first)) put(spot, size.other, false);
  return placed;
}

/** A place has a name in each language of the site. */
export const nameFields = [
  ['name', 'English'],
  ['nameUk', 'Українська'],
  ['nameRu', 'Русский'],
] as const;

export const zones: MapZone[] = ['a', 'mid', 'b', 't', 'ct'];

/** The spots by the part of the map they are in; the ones nobody placed come last. */
export const byZone = (positions: LineupPosition[]) =>
  [...zones, null]
    .map((zone) => ({
      zone,
      positions: positions
        .filter((position) => position.zone === zone)
        .toSorted((one, other) => one.label.localeCompare(other.label)),
    }))
    .filter((group) => group.positions.length > 0);

const plain = (text: string) => text.trim().toLocaleLowerCase();

/** Whether a part of any of its names was typed. */
export const called = (position: LineupPosition, text: string) =>
  [position.label, position.name, position.nameUk, position.nameRu].some(
    (name) => name && plain(name).includes(plain(text)),
  );

/** The spot people mean by a name in their own language or in English. */
export const spotNamed = (positions: LineupPosition[], text: string) =>
  positions.find(({ label }) => plain(label) === plain(text)) ??
  positions.find(({ name }) => plain(name) === plain(text));

/** A spot of any map in the reader's language, as lineups of one video can be on different maps. */
export const labelOn = (maps: LineupMap[], map: string, name: string | null) => {
  const positions = maps.find(({ id }) => id === map)?.positions ?? [];
  return positions.find((position) => plain(position.name) === plain(name ?? ''))?.label ?? name ?? '';
};

/** Lineups in the order the video shows them; those without a time come last. */
export const byStart = <Item extends Pick<Lineup, 'startsAt'>>(lineups: Item[]) =>
  lineups.toSorted((one, other) => (one.startsAt ?? Infinity) - (other.startsAt ?? Infinity) || 0);

/** The sorted lineups the same video shows, this one too. */
export const inVideo = (lineups: Lineup[], { videoId }: Lineup) =>
  byStart(lineups.filter((lineup) => lineup.videoId === videoId && lineup.side));

/** Seconds as people read them: 65 is 1:05. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** What people write as a time, in seconds: "1:05", "1.05" or "65"; null when empty, undefined when it isn't a time. */
export function secondsOf(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const [, minutes, seconds] = /^(?:(\d{1,2})[:.,])?(\d{1,3})$/.exec(text.trim()) ?? [];
  if (!seconds || (minutes && (seconds.length !== 2 || Number(seconds) > 59))) return undefined;
  return Number(minutes ?? 0) * 60 + Number(seconds);
}

export const rectangle = (from: ShapePoint, to: ShapePoint): ShapePoint[] => [
  from,
  { x: to.x, y: from.y },
  to,
  { x: from.x, y: to.y },
];
