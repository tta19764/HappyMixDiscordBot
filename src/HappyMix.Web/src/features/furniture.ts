import type { Box } from './plan';
import { kindOf, type RoomKind } from './rooms';

/**
 * Simple furniture seen from above, so a plan reads like a real one. It only shows what kind of room it is: nobody has
 * written down where each bed really stands. Sizes are in cells of the plan, about a meter each.
 */

/** Draws a piece whose back stands at y = 0, as if against the upper wall. */
interface Pen {
  box: (x: number, y: number, width: number, height: number) => void;
  round: (x: number, y: number, radius: number) => void;
  line: (x: number, y: number, toX: number, toY: number) => void;
}
interface Piece {
  width: number;
  height: number;
  draw: (pen: Pen) => void;
}

const piece = (width: number, height: number, draw: Piece['draw']): Piece => ({ width, height, draw });
const chair = (pen: Pen, x: number, y: number) => pen.box(x, y, 0.42, 0.42);

const pieces = {
  bed: piece(1.6, 2, (pen) => {
    pen.box(0, 0, 1.6, 2);
    pen.box(0.15, 0.12, 0.58, 0.4);
    pen.box(0.87, 0.12, 0.58, 0.4);
    pen.line(0, 0.75, 1.6, 0.75);
  }),
  cot: piece(0.95, 1.9, (pen) => {
    pen.box(0, 0, 0.95, 1.9);
    pen.box(0.17, 0.12, 0.61, 0.36);
    pen.line(0, 0.68, 0.95, 0.68);
  }),
  wardrobe: piece(1.5, 0.55, (pen) => {
    pen.box(0, 0, 1.5, 0.55);
    pen.line(0.75, 0, 0.75, 0.55);
    pen.line(0.62, 0.4, 0.62, 0.46);
    pen.line(0.88, 0.4, 0.88, 0.46);
  }),
  sofa: piece(2, 0.9, (pen) => {
    pen.box(0, 0, 2, 0.9);
    pen.box(0.2, 0.25, 0.8, 0.65);
    pen.box(1, 0.25, 0.8, 0.65);
  }),
  screen: piece(1.4, 0.4, (pen) => {
    pen.box(0, 0, 1.4, 0.4);
    pen.line(0.2, 0.22, 1.2, 0.22);
  }),
  dining: piece(2, 1.7, (pen) => {
    pen.box(0, 0.4, 2, 0.9);
    for (const x of [0.3, 1.28])
      for (const y of [0, 1.28]) {
        chair(pen, x, y);
      }
  }),
  coffee: piece(1.3, 0.75, (pen) => {
    pen.box(0, 0, 1.3, 0.75);
    pen.box(0.12, 0.12, 1.06, 0.51);
  }),
  round: piece(1.5, 1.5, (pen) => {
    pen.round(0.75, 0.75, 0.42);
    chair(pen, 0.54, -0.02);
    chair(pen, 0.54, 1.1);
    chair(pen, -0.02, 0.54);
    chair(pen, 1.1, 0.54);
  }),
  counter: piece(1.9, 0.6, (pen) => {
    pen.box(0, 0, 1.9, 0.6);
    pen.box(0.2, 0.12, 0.6, 0.36);
    pen.line(1.05, 0, 1.05, 0.6);
  }),
  stove: piece(0.65, 0.6, (pen) => {
    pen.box(0, 0, 0.65, 0.6);
    for (const x of [0.18, 0.47]) for (const y of [0.17, 0.43]) pen.round(x, y, 0.09);
  }),
  fridge: piece(0.75, 0.7, (pen) => {
    pen.box(0, 0, 0.75, 0.7);
    pen.line(0, 0.56, 0.75, 0.56);
  }),
  toilet: piece(0.5, 0.75, (pen) => {
    pen.box(0, 0, 0.5, 0.22);
    pen.round(0.25, 0.48, 0.24);
  }),
  sink: piece(0.7, 0.5, (pen) => {
    pen.box(0, 0, 0.7, 0.5);
    pen.round(0.35, 0.27, 0.16);
  }),
  tub: piece(1.7, 0.75, (pen) => {
    pen.box(0, 0, 1.7, 0.75);
    pen.box(0.12, 0.12, 1.46, 0.51);
    pen.round(0.35, 0.375, 0.07);
  }),
  car: piece(1.9, 4.1, (pen) => {
    pen.box(0, 0, 1.9, 4.1);
    pen.box(0.2, 1.1, 1.5, 0.6);
    pen.box(0.2, 1.7, 1.5, 1.4);
    pen.box(0.2, 3.1, 1.5, 0.35);
    pen.line(0.15, 0.12, 0.5, 0.12);
    pen.line(1.4, 0.12, 1.75, 0.12);
  }),
  shelf: piece(1.8, 0.45, (pen) => {
    pen.box(0, 0, 1.8, 0.45);
    pen.line(0.6, 0, 0.6, 0.45);
    pen.line(1.2, 0, 1.2, 0.45);
  }),
  crates: piece(1.15, 0.75, (pen) => {
    pen.box(0, 0, 0.7, 0.7);
    pen.line(0, 0, 0.7, 0.7);
    pen.line(0.7, 0, 0, 0.7);
    pen.box(0.76, 0, 0.38, 0.38);
  }),
  washer: piece(0.65, 0.65, (pen) => {
    pen.box(0, 0, 0.65, 0.65);
    pen.round(0.325, 0.35, 0.2);
  }),
  tank: piece(1, 1, (pen) => {
    pen.round(0.5, 0.5, 0.48);
    pen.round(0.5, 0.5, 0.18);
  }),
  lantern: piece(1.6, 1.6, (pen) => {
    pen.round(0.8, 0.8, 0.78);
    pen.round(0.8, 0.8, 0.45);
    pen.line(0.8, 0.02, 0.8, 1.58);
    pen.line(0.02, 0.8, 1.58, 0.8);
  }),
  desk: piece(1.4, 1.2, (pen) => {
    pen.box(0, 0, 1.4, 0.65);
    pen.line(0.4, 0.16, 1, 0.16);
    pen.box(0.45, 0.36, 0.5, 0.14);
    pen.round(0.7, 0.93, 0.23);
  }),
  bench: piece(1.6, 0.45, (pen) => {
    pen.box(0, 0, 1.6, 0.45);
    pen.line(0, 0.15, 1.6, 0.15);
  }),
  pupil: piece(0.95, 1, (pen) => {
    pen.box(0, 0, 0.95, 0.45);
    chair(pen, 0.265, 0.53);
  }),
  pew: piece(2.4, 0.5, (pen) => {
    pen.box(0, 0, 2.4, 0.5);
    pen.line(0, 0.14, 2.4, 0.14);
  }),
  tree: piece(1.5, 1.5, (pen) => {
    pen.round(0.75, 0.75, 0.72);
    pen.round(0.75, 0.75, 0.16);
  }),
  bush: piece(0.9, 0.9, (pen) => {
    pen.round(0.45, 0.45, 0.42);
    pen.round(0.45, 0.45, 0.2);
  }),
  fire: piece(1.4, 1.4, (pen) => {
    pen.round(0.7, 0.7, 0.66);
    pen.line(0.35, 0.35, 1.05, 1.05);
    pen.line(1.05, 0.35, 0.35, 1.05);
    pen.round(0.7, 0.7, 0.2);
  }),
};
type PieceName = keyof typeof pieces;

interface Fitting {
  /** In the middle of the room, first. */
  middle?: PieceName;
  /** Rows of the same piece that fill the room, instead of one in the middle. */
  rows?: PieceName;
  /** Along the walls, as long as there is a place. */
  walls?: PieceName[];
  /** Again for every so many cells of a large room. */
  each?: number;
}

/** The first that fits the name; the rest go by their kind. */
const named: [RegExp, Fitting][] = [
  [/garage/i, { middle: 'car', walls: ['shelf', 'crates', 'crates'] }],
  [/kitchen|scullery|bake house/i, { walls: ['counter', 'stove', 'fridge', 'counter'], middle: 'dining' }],
  [/cafeteria$|dining area|food tent/i, { rows: 'dining' }],
  [/dining/i, { middle: 'dining', walls: ['wardrobe', 'shelf'] }],
  [/counter|\bbar\b/i, { walls: ['counter', 'fridge', 'counter', 'stove'] }],
  [/tea room|break room|games|day room/i, { middle: 'round', walls: ['sofa', 'screen', 'shelf'], each: 40 }],
  [/hobby|trophy/i, { middle: 'round', walls: ['shelf', 'shelf', 'desk'] }],
  [/master bedroom/i, { walls: ['bed', 'wardrobe', 'screen'] }],
  [/twin|dorm/i, { walls: ['cot', 'cot', 'wardrobe', 'cot', 'cot'] }],
  [/\bblock\b/i, { walls: ['cot', 'toilet', 'cot', 'sink', 'cot', 'toilet', 'cot', 'sink'] }],
  [/toilets|(boys|girls|teachers|men|women)'s? bathroom/i, { walls: ['toilet', 'toilet', 'toilet', 'sink', 'sink'] }],
  [/locker room/i, { walls: ['wardrobe', 'wardrobe', 'wardrobe', 'tub'], middle: 'bench' }],
  [/toilet/i, { walls: ['toilet', 'sink'] }],
  [/laundry|wash house|linen/i, { walls: ['washer', 'washer', 'washer', 'shelf'] }],
  [/^utility|basement utility|maintenance/i, { walls: ['washer', 'tank', 'shelf', 'crates'] }],
  [/boiler/i, { walls: ['tank', 'tank', 'shelf'] }],
  [/lantern/i, { middle: 'lantern' }],
  [/closet|wardrobe/i, { walls: ['shelf', 'wardrobe'] }],
  [/work room/i, { walls: ['desk', 'shelf', 'crates'] }],
  [/basement$|attic space|^attic$/i, { walls: ['shelf', 'crates', 'washer', 'crates', 'tank'], each: 40 }],
  [/classroom|lecture/i, { rows: 'pupil' }],
  [/chapel/i, { rows: 'pew' }],
  [/library/i, { middle: 'dining', walls: ['shelf', 'shelf', 'shelf', 'shelf', 'shelf', 'shelf'] }],
  [/operating|examination|infirmary|morgue/i, { middle: 'cot', walls: ['counter', 'shelf', 'cot', 'cot'] }],
  [/waiting|visit|reception|inspection/i, { walls: ['desk', 'bench', 'bench', 'bench'], each: 40 }],
  [/basketball|gym/i, { walls: ['bench', 'bench', 'bench', 'bench'] }],
  [/campfire/i, { middle: 'fire', walls: ['bench', 'bench'] }],
  [/picnic/i, { rows: 'dining', walls: ['bench'] }],
  [/pier|balcony|bench/i, { walls: ['bench'] }],
];
/** Corridors stay free, so the way through the map is seen at once. */
const byKind: Record<Exclude<RoomKind, 'hall'>, Fitting> = {
  sleep: { walls: ['cot', 'wardrobe', 'desk'] },
  living: { walls: ['sofa', 'screen', 'shelf'], middle: 'coffee' },
  bath: { walls: ['tub', 'toilet', 'sink'] },
  work: { walls: ['desk', 'shelf', 'shelf', 'wardrobe'], each: 40 },
  storage: { walls: ['shelf', 'crates', 'shelf', 'crates'], each: 40 },
  outside: { walls: ['tree', 'bush', 'tree', 'bush'], each: 30 },
};

type Turn = 0 | 1 | 2 | 3;
interface Placed extends Box {
  name: PieceName;
  /** Quarters clockwise: 0 stands at the upper wall, 1 at the right one, 2 at the lower one, 3 at the left one. */
  turn: Turn;
}

const cut = (value: number) => Math.round(value * 1000) / 1000;

function pathOf({ name, x, y, turn }: Placed, scale: number) {
  const { width, height, draw } = pieces[name];
  const spin = [
    (px: number, py: number) => [px, py],
    (px: number, py: number) => [height - py, px],
    (px: number, py: number) => [width - px, height - py],
    (px: number, py: number) => [py, width - px],
  ][turn] as (px: number, py: number) => [number, number];
  const at = (px: number, py: number) => {
    const [ownX, ownY] = spin(px, py);
    return `${cut(x + ownX * scale)} ${cut(y + ownY * scale)}`;
  };
  let path = '';
  draw({
    box: (bx, by, across, down) => {
      path += `M${at(bx, by)}L${at(bx + across, by)}L${at(bx + across, by + down)}L${at(bx, by + down)}Z`;
    },
    round: (cx, cy, radius) => {
      const own = cut(radius * scale);
      const half = `A${own} ${own} 0 1 1 `;
      path += `M${at(cx - radius, cy)}${half}${at(cx + radius, cy)}${half}${at(cx - radius, cy)}Z`;
    },
    line: (lx, ly, toX, toY) => {
      path += `M${at(lx, ly)}L${at(toX, toY)}`;
    },
  });
  return path;
}

/** The furniture of a room as one path, drawn into the largest rectangle inside of it. The same every time. */
export function furnish(room: string, inside: Box): string {
  const kind = kindOf(room);
  if (kind === 'hall') return '';
  const set = named.find(([words]) => words.test(room))?.[1] ?? byKind[kind];
  const short = Math.min(inside.width, inside.height);
  // Rough plans have rooms of two or three cells; their furniture gets smaller.
  const scale = Math.min(1, Math.max(0.6, short / 3.2));
  const wall = 0.14;
  const free = 0.22;
  const placed: Placed[] = [];
  const fits = (box: Box, gap = free) =>
    box.x >= inside.x + wall - 0.001 &&
    box.y >= inside.y + wall - 0.001 &&
    box.x + box.width <= inside.x + inside.width - wall + 0.001 &&
    box.y + box.height <= inside.y + inside.height - wall + 0.001 &&
    placed.every(
      (other) =>
        box.x >= other.x + other.width + gap ||
        other.x >= box.x + box.width + gap ||
        box.y >= other.y + other.height + gap ||
        other.y >= box.y + box.height + gap,
    );
  const sizeOf = (name: PieceName, turn: Turn) => {
    const { width, height } = pieces[name];
    return turn % 2 === 0
      ? { width: width * scale, height: height * scale }
      : { width: height * scale, height: width * scale };
  };
  let seed = 0;
  for (const letter of room) seed = (seed * 31 + letter.charCodeAt(0)) % 9973;

  const atWall = (name: PieceName, first: number) => {
    for (let step = 0; step < 4; step++) {
      const turn = ((first + step) % 4) as Turn;
      const { width, height } = sizeOf(name, turn);
      const right = inside.x + inside.width - wall - width;
      const bottom = inside.y + inside.height - wall - height;
      const left = inside.x + wall;
      const top = inside.y + wall;
      const spots: [number, number][] =
        turn % 2 === 0
          ? [left, right, (left + right) / 2, left + (right - left) / 4, right - (right - left) / 4].map((x) => [
              x,
              turn === 0 ? top : bottom,
            ])
          : [top, bottom, (top + bottom) / 2, top + (bottom - top) / 4, bottom - (bottom - top) / 4].map((y) => [
              turn === 1 ? right : left,
              y,
            ]);
      for (const [x, y] of spots)
        if (fits({ x, y, width, height })) {
          placed.push({ name, turn, x, y, width, height });
          return;
        }
    }
  };

  if (set.rows) {
    const { width, height } = sizeOf(set.rows, 0);
    const gap = 0.45 * scale;
    const across = Math.max(1, Math.floor((inside.width - 2 * wall + gap) / (width + gap)));
    const down = Math.max(1, Math.floor((inside.height - 2 * wall + gap) / (height + gap)));
    const left = inside.x + (inside.width - across * (width + gap) + gap) / 2;
    const top = inside.y + (inside.height - down * (height + gap) + gap) / 2;
    for (let row = 0; row < down; row++)
      for (let column = 0; column < across; column++) {
        const box = { x: left + column * (width + gap), y: top + row * (height + gap), width, height };
        if (fits(box, 0)) placed.push({ name: set.rows, turn: 0, ...box });
      }
  }
  if (set.middle) {
    // Along the room, with a way around it unless it is a car in a narrow garage.
    const long = pieces[set.middle].width >= pieces[set.middle].height;
    const turn: Turn = long === inside.width >= inside.height ? 0 : 1;
    const { width, height } = sizeOf(set.middle, turn);
    const around = set.middle === 'car' ? 0 : 0.5 * scale;
    if (width + 2 * around <= inside.width && height + 2 * around <= inside.height) {
      const x = inside.x + (inside.width - width) / 2;
      const y = inside.y + (inside.height - height) / 2;
      placed.push({ name: set.middle, turn, x, y, width, height });
    }
  }
  const times = set.each ? Math.max(1, Math.round((inside.width * inside.height) / set.each)) : 1;
  for (let time = 0; time < Math.min(times, 4); time++)
    for (const [index, name] of (set.walls ?? []).entries()) atWall(name, seed + index + time);
  return placed.map((item) => pathOf(item, scale)).join('');
}
