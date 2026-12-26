/**
 * What card effects are made of. The site and the app both draw them from here: things that each go their own way, near
 * ones big, clear and quick, far ones small, faint and slow, and bands along the bottom.
 */
export type Tint = 'snow' | 'sky' | 'mint' | 'amber' | 'coral' | 'pink' | 'violet';

export interface Thing {
  id: string;
  /** A file in pictures/. With a tint only its shape counts. */
  picture: string;
  tint?: Tint;
  /** In percent of the card. */
  left: number;
  /** Where it stays, or rests when nothing may move, in percent. */
  top: number;
  /** In pixels. */
  size: number;
  /** How tall it is for its size. */
  tall?: number;
  shown: number;
  /** How it goes through the card. */
  way: 'fall' | 'rise' | 'wander' | 'stay';
  seconds: number;
  late: number;
  /** What it does on its way. */
  own?: 'sway' | 'tumble' | 'twinkle' | 'blink' | 'shoot' | 'splash' | 'breathe';
  ownSeconds?: number;
  /** How far to the side, in pixels. */
  drift?: number;
  /** How it is turned, in degrees. */
  turn?: number;
  strip?: { count: number; seconds: number };
}

/** A picture that repeats along the bottom and passes by. */
export interface Band {
  picture: string;
  tint: Tint;
  /** In percent of the card. */
  height: number;
  shown: number;
  seconds: number;
  back?: boolean;
}

export interface Scene {
  things: Thing[];
  bands?: Band[];
  /** A floor of lines that comes closer. */
  floor?: boolean;
}

/** The lines of the floor, from the horizon to the eye, in percent of it, and where those that go away end at the bottom. */
export const depths = Array.from({ length: 12 }, (_, index) => 100 / (12 - index));
export const rays = Array.from({ length: 41 }, (_, index) => 50 + (index - 20) * 17);

/** Always the same "random" number from 0 to 1. */
const chance = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
};
const between = (seed: number, from: number, to: number) => from + chance(seed) * (to - from);
const round = (value: number) => Math.round(value * 100) / 100;

type Made = Omit<Thing, 'id' | 'left' | 'top' | 'late'> & Partial<Pick<Thing, 'left' | 'top' | 'late'>>;

/** So many things, spread evenly without looking like a grid: 0.5698 and 0.7549 do that in two directions. The first dozen has some of every kind: small cards show only it. */
const many = (count: number, make: (index: number, near: number) => Made): Thing[] =>
  Array.from({ length: count }, (_, index) => {
    // 1 is close to the eye, 0 far away.
    const near = ((index * 5) % 9) / 8;
    const made = make(index, near);
    return {
      ...made,
      id: `${made.picture}${index}`,
      left: round(made.left ?? ((index * 56.98 + 7) % 100) - 2),
      top: round(made.top ?? (index * 75.49 + 9) % 100),
      late: round(made.late ?? chance(index + 300) * made.seconds),
      size: round(made.size),
      shown: round(made.shown),
      seconds: round(made.seconds),
      ownSeconds: made.ownSeconds && round(made.ownSeconds),
      drift: made.drift && round(made.drift),
      turn: made.turn && round(made.turn),
    };
  });

const paper: Tint[] = ['pink', 'mint', 'amber', 'sky', 'violet', 'coral'];

const night = (count: number, lowest: number) =>
  many(count, (index) => {
    const bright = index % 5 === 0;
    return {
      picture: bright ? 'glint' : index % 5 === 3 ? 'star' : 'soft',
      tint: index % 4 === 1 ? 'amber' : index % 4 === 3 ? 'violet' : 'snow',
      top: (index * 75.49 + 9) % lowest,
      size: bright ? between(index, 16, 30) : index % 5 === 3 ? between(index, 9, 15) : between(index, 2, 4),
      shown: bright ? 0.8 : between(index + 9, 0.45, 0.85),
      way: 'stay',
      own: 'twinkle',
      seconds: 0,
      ownSeconds: between(index + 5, 1.6, 4.5),
      late: between(index + 7, 0, 8),
    };
  });

export const effects: Record<string, Scene> = {
  'effect-snow': {
    things: many(26, (index, near) => {
      const flake = index % 3 === 0;
      const blurred = near > 0.85;
      return {
        picture: flake ? 'flake' : 'soft',
        tint: 'snow',
        size: flake ? 9 + near * 9 : blurred ? 15 : 3 + near * 5,
        shown: blurred && !flake ? 0.25 : 0.5 + near * 0.4,
        way: 'fall',
        seconds: 19 - near * 9 + chance(index) * 3,
        own: 'sway',
        ownSeconds: between(index + 3, 2.6, 5),
        drift: 5 + near * 10,
        turn: flake ? 70 : 0,
      };
    }),
    bands: [{ picture: 'heat', tint: 'snow', height: 16, shown: 0.28, seconds: 60 }],
  },
  'effect-stars': {
    things: [
      ...night(26, 100),
      ...many(2, (index) => ({
        picture: 'meteor',
        tint: 'snow',
        left: [62, 30][index],
        top: [6, 28][index],
        size: 84,
        tall: 0.105,
        shown: 0.9,
        way: 'stay',
        own: 'shoot',
        seconds: 0,
        ownSeconds: [9, 14][index],
        late: [3, 9][index],
        turn: -28,
        drift: -170,
      })),
      ...many(3, (index) => ({
        picture: 'mist',
        tint: index % 2 ? 'sky' : 'violet',
        left: [-15, 45, 10][index],
        top: [5, 35, 62][index],
        size: 190,
        shown: 0.13,
        way: 'stay',
        own: 'breathe',
        seconds: 0,
        ownSeconds: 7 + index * 2,
      })),
    ],
  },
  'effect-embers': {
    things: many(24, (index, near) => ({
      picture: 'ember',
      size: 4 + near * 9 + (index % 6 === 0 ? 5 : 0),
      shown: 0.55 + near * 0.4,
      way: 'rise',
      seconds: 9 - near * 4 + chance(index) * 2,
      own: 'sway',
      ownSeconds: between(index + 3, 0.9, 2.2),
      drift: 4 + near * 9,
    })),
    bands: [
      { picture: 'heat', tint: 'coral', height: 42, shown: 0.34, seconds: 13 },
      { picture: 'heat', tint: 'amber', height: 26, shown: 0.32, seconds: 8, back: true },
    ],
  },
  'effect-grid': { things: night(14, 42), floor: true },
  'effect-waves': {
    things: many(7, (index) => ({
      picture: 'glint',
      tint: 'snow',
      top: 58 + chance(index) * 30,
      size: between(index + 4, 9, 18),
      shown: 0.7,
      way: 'stay',
      own: 'twinkle',
      seconds: 0,
      ownSeconds: between(index, 1.8, 4),
      late: index * 1.3,
    })),
    bands: [
      { picture: 'wave-1', tint: 'violet', height: 46, shown: 0.26, seconds: 26, back: true },
      { picture: 'wave-2', tint: 'sky', height: 36, shown: 0.32, seconds: 17 },
      { picture: 'wave-1', tint: 'mint', height: 23, shown: 0.36, seconds: 11, back: true },
    ],
  },
  'effect-rain': {
    things: [
      ...many(24, (index, near) => ({
        picture: 'drop',
        tint: 'sky',
        size: 1.6 + near * 1.9,
        tall: 9.6,
        shown: 0.25 + near * 0.5,
        way: 'fall',
        seconds: 1.5 - near * 0.75 + chance(index) * 0.25,
        turn: 7,
      })),
      ...many(7, (index) => ({
        picture: 'splash',
        tint: 'sky',
        left: (index * 61.8 + 4) % 94,
        top: 90 + (index % 3) * 3,
        size: between(index, 9, 17),
        tall: 0.5,
        shown: 0.7,
        way: 'stay',
        own: 'splash',
        seconds: 0,
        ownSeconds: between(index + 2, 0.7, 1.2),
        late: index * 0.37,
      })),
    ],
    bands: [{ picture: 'heat', tint: 'sky', height: 34, shown: 0.2, seconds: 34 }],
  },
  'effect-bubbles': {
    things: many(17, (index, near) => ({
      picture: 'bubble',
      size: 6 + near * near * 30,
      shown: 0.5 + near * 0.35,
      way: 'rise',
      seconds: 15 - near * 6 + chance(index) * 3,
      own: 'sway',
      ownSeconds: between(index + 3, 1.8, 3.6),
      drift: 4 + near * 8,
      turn: 8,
    })),
    bands: [{ picture: 'heat', tint: 'sky', height: 30, shown: 0.16, seconds: 30 }],
  },
  'effect-leaves': {
    things: many(16, (index, near) => ({
      picture: `leaf-${(index % 4) + 1}`,
      size: 9 + near * 14,
      shown: 0.5 + near * 0.4,
      way: 'fall',
      seconds: 15 - near * 6 + chance(index) * 3,
      own: 'tumble',
      ownSeconds: between(index + 3, 3.6, 6.5),
      drift: 10 + near * 16,
      turn: between(index + 8, -60, 60),
    })),
  },
  'effect-fireflies': {
    things: many(17, (index, near) => ({
      picture: 'firefly',
      tint: index % 4 === 3 ? 'mint' : 'amber',
      size: 13 + near * 20,
      shown: 0.55 + near * 0.45,
      way: 'wander',
      seconds: between(index, 9, 17),
      own: 'blink',
      ownSeconds: between(index + 3, 2.4, 5.2),
      drift: (index % 2 ? 1 : -1) * between(index + 6, 14, 34),
    })),
    bands: [{ picture: 'heat', tint: 'mint', height: 30, shown: 0.2, seconds: 40 }],
  },
  'effect-confetti': {
    things: many(24, (index, near) => {
      const ribbon = index % 5 === 2;
      return {
        picture: ribbon ? 'ribbon' : index % 7 === 5 ? 'soft' : 'paper',
        tint: paper[index % 6],
        size: ribbon ? 6 + near * 5 : index % 7 === 5 ? 4 + near * 4 : 4 + near * 5,
        tall: ribbon ? 2.14 : index % 7 === 5 ? 1 : 1.33,
        shown: 0.5 + near * 0.4,
        way: 'fall',
        seconds: 10 - near * 4 + chance(index) * 2,
        own: 'tumble',
        ownSeconds: between(index + 3, 1.3, 2.8),
        drift: 5 + near * 9,
        turn: between(index + 8, -80, 80),
      };
    }),
  },
  'effect-coins': {
    things: many(15, (index, near) => ({
      picture: 'coin',
      size: 10 + near * 13,
      shown: 0.5 + near * 0.4,
      way: 'fall',
      seconds: 10 - near * 4 + chance(index) * 2,
      own: 'sway',
      ownSeconds: between(index + 3, 2, 4),
      drift: 2 + near * 4,
      turn: 14,
      strip: { count: 16, seconds: between(index + 1, 1, 1.9) },
    })),
  },
};
