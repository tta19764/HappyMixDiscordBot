import type { CursedSpot, FuseBoxSpot, MapLayout, PhasmoMap, PlanFloor } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';

/** The plans of the maps, for the site and the app: outlines from the grid of letters, and what stands in each room. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Room {
  name: string;
  /** The outline, in cells. */
  path: string;
  /** The largest rectangle inside, where the name and the marks go. */
  inside: Box;
  open: boolean;
}

export interface Drawing {
  /** What to show: the open rooms with a little air around. */
  view: Box;
  rooms: Room[];
  /** One line per step. */
  stairs: string;
}

const stairs = '=';

function cellsOf(rows: string[], key: string) {
  const cells: [number, number][] = [];
  for (const [y, row] of rows.entries()) for (let x = 0; x < row.length; x++) if (row[x] === key) cells.push([x, y]);
  return cells;
}

/** The outline of every cell with this letter, with its corners only. */
function outline(rows: string[], key: string) {
  const at = (x: number, y: number) => rows[y]?.[x] === key;
  // Clockwise along each side that has another room behind it.
  const next = new Map<string, [number, number][]>();
  const side = (x: number, y: number, toX: number, toY: number) => {
    const from = `${x},${y}`;
    next.set(from, [...(next.get(from) ?? []), [toX, toY]]);
  };
  for (const [x, y] of cellsOf(rows, key)) {
    if (!at(x, y - 1)) side(x, y, x + 1, y);
    if (!at(x + 1, y)) side(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) side(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) side(x, y + 1, x, y);
  }
  let path = '';
  for (const start of next.keys()) {
    let point = start.split(',').map(Number) as [number, number];
    const points: [number, number][] = [];
    for (;;) {
      const to = next.get(point.join(','))?.pop();
      if (!to) break;
      points.push(point);
      point = to;
    }
    const corners = points.filter(([x, y], index) => {
      const [beforeX, beforeY] = points.at(index - 1) ?? [x, y];
      const [afterX, afterY] = points[(index + 1) % points.length] ?? [x, y];
      return !((beforeX === x && x === afterX) || (beforeY === y && y === afterY));
    });
    if (corners.length > 0) path += `M${corners.map((corner) => corner.join(' ')).join('L')}Z`;
  }
  return path;
}

function largestInside(rows: string[], key: string): Box {
  let best: Box = { x: 0, y: 0, width: 0, height: 0 };
  for (const [x, y] of cellsOf(rows, key)) {
    let width = Number.POSITIVE_INFINITY;
    for (let height = 1; rows[y + height - 1]?.[x] === key; height++) {
      let across = 0;
      while (across < width && rows[y + height - 1]?.[x + across] === key) across++;
      width = across;
      if (width * height > best.width * best.height) best = { x, y, width, height };
    }
  }
  return best;
}

/** A floor of a map; rooms that a Restricted version closes stay, faded, but don't decide what is shown. */
export function draw({ rows, rooms }: PlanFloor, open?: string[] | null): Drawing {
  const drawn = Object.entries(rooms).map(([key, name]) => ({
    name,
    path: outline(rows, key),
    inside: largestInside(rows, key),
    open: !open || open.includes(name),
  }));
  const shown = Object.entries(rooms)
    .filter(([, name]) => !open || open.includes(name))
    .flatMap(([key]) => cellsOf(rows, key));
  if (!open) shown.push(...cellsOf(rows, stairs));
  const width = rows[0]?.length ?? 0;
  const left = Math.max(0, Math.min(...shown.map(([x]) => x)) - 1);
  const top = Math.max(0, Math.min(...shown.map(([, y]) => y)) - 1);
  const right = Math.min(width, Math.max(...shown.map(([x]) => x)) + 2);
  const bottom = Math.min(rows.length, Math.max(...shown.map(([, y]) => y)) + 2);
  return {
    view: { x: left, y: top, width: right - left, height: bottom - top },
    rooms: drawn,
    stairs: cellsOf(rows, stairs)
      .map(([x, y]) => `M${x} ${y + 0.25}h1M${x} ${y + 0.75}h1`)
      .join(''),
  };
}

export type MarkKind = 'fuse' | 'exit' | 'hiding' | 'cursed';

export const markKinds: Record<MarkKind, { icon: IconName; label: TextKey; color: string }> = {
  fuse: { icon: 'bolt', label: 'Ph_FuseBox', color: 'c-amber' },
  exit: { icon: 'door', label: 'Ph_Exits', color: 'c-mint' },
  hiding: { icon: 'locker', label: 'Ph_Hiding', color: 'c-sky' },
  cursed: { icon: 'eye', label: 'Ph_Cursed', color: 'c-violet' },
};
export const allMarks = Object.keys(markKinds) as MarkKind[];

export interface Contents {
  fuse: FuseBoxSpot[];
  exit: number;
  hiding: number;
  cursed: CursedSpot[];
}

export const contentsOf = (layout: MapLayout, room: string): Contents => ({
  fuse: layout.fuseBoxes.filter((spot) => spot.room === room),
  exit: layout.exits.filter((name) => name === room).length,
  hiding: layout.hiding.filter((name) => name === room).length,
  cursed: layout.cursed.filter((spot) => spot.room === room),
});

/** How many of each kind the map has. */
export const totals = (layout: MapLayout): Record<MarkKind, number> => ({
  fuse: layout.fuseBoxes.length,
  exit: layout.exits.length,
  hiding: layout.hiding.length,
  cursed: layout.cursed.length,
});

export function marksOf(layout: MapLayout, room: string, shown: MarkKind[]) {
  const contents = contentsOf(layout, room);
  const counts = {
    fuse: contents.fuse.length,
    exit: contents.exit,
    hiding: contents.hiding,
    cursed: contents.cursed.length,
  };
  return shown.map((kind) => ({ kind, count: counts[kind] })).filter(({ count }) => count > 0);
}

/** What a room is like, besides what stands in it. */
export function traitsOf(map: PhasmoMap, layout: MapLayout, room: string): TextKey[] {
  const traits: [string[], TextKey][] = [
    [layout.noGhost, 'Ph_Room_NoGhost'],
    [layout.noBone, 'Ph_Room_NoBone'],
    [layout.noLight, 'Ph_Room_NoLight'],
    [layout.dim, 'Ph_Room_Dim'],
    [layout.noEvents, 'Ph_Room_NoEvents'],
    [map.unheated, 'Ph_Room_Unheated'],
  ];
  return traits.filter(([rooms]) => rooms.includes(room)).map(([, text]) => text);
}

export interface Placed {
  /** The name in lines, or none when it doesn't fit at this size. */
  lines: { text: string; x: number; y: number }[];
  marks: { kind: MarkKind; count: number; x: number; y: number; width: number; size: number }[];
}

export const fontSize = 11;
const lineHeight = 12.5;
/** An average letter of the interface font at that size. */
const letter = 6.1;

function wrap(name: string, most: number) {
  const lines: string[] = [];
  for (const word of name.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= most) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.every((line) => line.length <= most) ? lines : [];
}

/** Marks in rows no wider than the room, as large as they can be. */
function rowsOf(marks: { kind: MarkKind; count: number }[], width: number, height: number) {
  for (let size = 20; ; size -= 2) {
    const gap = 2;
    const rows: { kind: MarkKind; count: number; width: number }[][] = [[]];
    let used = 0;
    let fits = true;
    for (const mark of marks) {
      const own = mark.count > 1 ? size * 1.6 : size;
      if (own > width) fits = false;
      if (used > 0 && used + gap + own > width) {
        rows.push([]);
        used = 0;
      }
      rows.at(-1)?.push({ ...mark, width: own });
      used += (used > 0 ? gap : 0) + own;
    }
    if ((fits && rows.length * (size + gap) - gap <= height) || size <= 8) return { rows, size, gap };
  }
}

/** Where the name and the marks of a room go when a cell is `unit` pixels wide. All in pixels, from the plan's corner. */
export function place(room: Room, marks: { kind: MarkKind; count: number }[], unit: number): Placed {
  const width = room.inside.width * unit;
  const height = room.inside.height * unit;
  const middle = room.inside.x * unit + width / 2;
  const { rows, size, gap } = rowsOf(marks, width - 3, height - 3);
  const marksHeight = marks.length > 0 ? rows.length * (size + gap) : 0;
  const lines = wrap(room.name, Math.floor((width - 6) / letter));
  const named = lines.length > 0 && lines.length * lineHeight + marksHeight <= height - 4;
  const all = (named ? lines.length * lineHeight : 0) + marksHeight;
  let y = room.inside.y * unit + (height - all) / 2;
  const placed: Placed = { lines: [], marks: [] };
  if (named)
    for (const text of lines) {
      placed.lines.push({ text, x: middle, y: y + lineHeight * 0.76 });
      y += lineHeight;
    }
  if (marks.length > 0)
    for (const row of rows) {
      let x = middle - (row.reduce((sum, mark) => sum + mark.width + gap, 0) - gap) / 2;
      y += gap / 2;
      for (const mark of row) {
        placed.marks.push({ ...mark, x, y, size });
        x += mark.width + gap;
      }
      y += size + gap / 2;
    }
  return placed;
}

/** The floors with a room to enter, from the top one down. */
export const floorsOf = (map: PhasmoMap, layout: MapLayout) =>
  map.plans
    .filter((plan) => Object.values(plan.rooms).some((room) => !layout.open || layout.open.includes(room)))
    .toSorted((one, other) => Number(Boolean(one.area)) - Number(Boolean(other.area)) || other.level - one.level);

/** The floor to open first: the one with the most rooms to enter. */
export function mainFloor(map: PhasmoMap, layout: MapLayout) {
  const rooms = (plan: PlanFloor) =>
    Object.values(plan.rooms).filter((room) => !layout.open || layout.open.includes(room)).length;
  return floorsOf(map, layout).toSorted((one, other) => rooms(other) - rooms(one) || one.level - other.level)[0];
}

export const roomsOf = (plan: PlanFloor, layout: MapLayout) =>
  Object.values(plan.rooms)
    .filter((room) => !layout.open || layout.open.includes(room))
    .toSorted();

export const floorName = (plan: PlanFloor): [TextKey, number] =>
  plan.area ? ['Ph_CabinFloor', plan.level] : plan.level === 0 ? ['Ph_Basement', 0] : ['Ph_Floor', plan.level];

/** The same room with how many times it is named, in the order of the list. */
export function counted(rooms: string[]) {
  const counts = new Map<string, number>();
  for (const room of rooms) counts.set(room, (counts.get(room) ?? 0) + 1);
  return [...counts].map(([room, count]) => ({ room, count }));
}

export const layoutNames: Record<string, TextKey> = {
  full: 'Ph_Layout_full',
  restricted: 'Ph_Layout_restricted',
  first: 'Ph_Layout_first',
  second: 'Ph_Layout_second',
  'first-left': 'Ph_Layout_first_left',
  'first-right': 'Ph_Layout_first_right',
  'second-left': 'Ph_Layout_second_left',
  'second-right': 'Ph_Layout_second_right',
  courtyard: 'Ph_Layout_courtyard',
  male: 'Ph_Layout_male',
  female: 'Ph_Layout_female',
  hospital: 'Ph_Layout_hospital',
  'restricted-wing': 'Ph_Layout_restricted_wing',
};

/** Maps with this text in their name or a room, that can be played in this size. */
export function findMaps(maps: PhasmoMap[], text: string, size: string) {
  const wanted = text.trim().toLowerCase();
  return maps.filter(
    (map) =>
      (size === '' || map.layouts.some((layout) => layout.size === size)) &&
      (map.name.toLowerCase().includes(wanted) ||
        map.plans.some((plan) => Object.values(plan.rooms).some((room) => room.toLowerCase().includes(wanted)))),
  );
}
