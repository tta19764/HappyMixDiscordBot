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
  way: 'fall' | 'rise' | 'wander' | 'cross' | 'stay';
  /** It crosses from the right to the left, as a mirror image. */
  back?: boolean;
  seconds: number;
  late: number;
  /** What it does on its way. */
  own?: 'sway' | 'tumble' | 'twinkle' | 'blink' | 'shoot' | 'splash' | 'breathe' | 'spin' | 'echo';
  ownSeconds?: number;
  /** How far to the side, in pixels. */
  drift?: number;
  /** How it is turned, in degrees. */
  turn?: number;
  /** Its middle, not its corner, is at left and top, and so many pixels to the right and down from there. */
  middle?: [number, number];
  strip?: { count: number; seconds: number };
}

/** A picture that repeats along the bottom and passes by. */
export interface Band {
  picture: string;
  tint?: Tint;
  /** In percent of the card. */
  height: number;
  /** How high above the bottom, in percent. */
  above?: number;
  shown: number;
  seconds: number;
  back?: boolean;
}

export interface Scene {
  /** A picture that fills the card. The point at left and top, in percent, is there in cards of every shape. */
  ground?: { picture: string; left: number; top: number };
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

/** The jobs of a Barotrauma crew: what each of them sees at work, around this point of the card. */
const [workLeft, workTop] = [60, 36];
const work = (picture: string) => ({ picture, left: workLeft, top: workTop });
const atWork = (picture: string, size: number, more: Partial<Thing> = {}): Thing => ({
  id: `${picture}${more.middle ?? ''}${more.late ?? ''}`,
  picture,
  left: workLeft,
  top: workTop,
  size,
  shown: 1,
  way: 'stay',
  seconds: 0,
  late: 0,
  middle: [0, 0],
  ...more,
});
/** The light of the sonar goes round in this time, and what it finds lights up as it passes. */
const sonarSeconds = 5;
const found = (degrees: number, far: number, size: number) => {
  const angle = (degrees * Math.PI) / 180;
  return atWork('soft', size, {
    tint: 'mint',
    middle: [round(Math.cos(angle) * far), round(Math.sin(angle) * far)],
    own: 'echo',
    ownSeconds: sonarSeconds,
    late: round(sonarSeconds * (1 - degrees / 360)),
  });
};
const air = (count: number, shown: number) =>
  many(count, (index, near) => ({
    picture: 'bubble',
    size: 4 + near * 10,
    shown: shown * (0.4 + near * 0.6),
    way: 'rise',
    seconds: 13 - near * 6,
    own: 'sway',
    ownSeconds: between(index + 3, 1.4, 2.8),
    drift: 3 + near * 5,
  }));

const jobs: Record<string, Scene> = {
  'job-captain': {
    ground: work('crew-captain'),
    things: [
      atWork('crew-sonar', 178),
      atWork('crew-sweep', 178, { own: 'spin', ownSeconds: sonarSeconds }),
      atWork('crew-ping', 150, { own: 'splash', ownSeconds: sonarSeconds, shown: 0.55 }),
      found(38, 40, 9),
      found(52, 47, 6),
      found(205, 30, 11),
      found(300, 36, 7),
    ],
  },
  'job-engineer': {
    ground: work('crew-engineer'),
    things: [
      atWork('crew-core', 210, { own: 'breathe', ownSeconds: 2.6, shown: 0.75 }),
      ...[
        [-52, 18, 0.4, 5.3],
        [58, 8, 2.9, 7.1],
        [4, 34, 5.2, 8.7],
      ].map(([x = 0, y = 0, late, ownSeconds]) =>
        atWork('crew-arc', 104, {
          tall: 0.6,
          middle: [x, y],
          own: 'blink',
          ownSeconds,
          late,
          strip: { count: 6, seconds: 0.55 },
        }),
      ),
      ...air(9, 0.75),
    ],
  },
  'job-mechanic': {
    ground: work('crew-mechanic'),
    things: [
      ...[0, 1, 2].map((index) =>
        atWork('crew-smoke', 120 + index * 26, {
          top: 12,
          left: 57 + index * 4,
          way: 'wander',
          seconds: 11 + index * 3,
          late: index * 4,
          drift: 16,
          own: 'breathe',
          ownSeconds: 4 + index,
          shown: 0.42,
        }),
      ),
      atWork('crew-sparks', 190, { middle: [0, 11], strip: { count: 10, seconds: 0.8 } }),
    ],
  },
  'job-securityOfficer': {
    ground: work('crew-securityOfficer'),
    things: [
      atWork('crew-beast', 210, {
        tall: 0.344,
        left: 0,
        top: 8,
        way: 'cross',
        back: true,
        seconds: 34,
        late: 15,
        shown: 0.95,
        middle: undefined,
      }),
      atWork('crew-beam', 640, { tall: 0.5, left: 96, top: 52, own: 'sway', ownSeconds: 6.5, turn: 13 }),
      ...[
        [12, 6.5, 0],
        [15, 6.5, 0.16],
        [9, 6.5, 0.32],
        [20, 9.5, 4],
      ].map(([turn, ownSeconds, late]) =>
        atWork('crew-shot', 86, {
          tall: 0.125,
          left: 94,
          top: 50,
          own: 'shoot',
          ownSeconds,
          late,
          turn: 180 + (turn ?? 0),
          drift: 260,
        }),
      ),
      atWork('soft', 230, { tint: 'coral', left: 100, top: 100, own: 'blink', ownSeconds: 2.4, shown: 0.34 }),
      ...air(5, 0.4),
    ],
  },
  'job-medicalDoctor': {
    ground: work('crew-medicalDoctor'),
    bands: [{ picture: 'crew-pulse', height: 30, above: 48, shown: 0.95, seconds: 7 }],
    things: many(10, (index, near) => ({
      picture: 'crew-cell',
      top: (index * 37 + 4) % 88,
      size: 13 + near * 30,
      shown: 0.55 + near * 0.4,
      way: 'cross',
      seconds: 15 - near * 7,
      own: 'tumble',
      ownSeconds: between(index, 5, 9),
      drift: 4,
      turn: between(index + 4, -60, 60),
    })),
  },
  'job-assistant': {
    ground: work('crew-assistant'),
    things: [
      atWork('crew-lamp', 330, { left: 40, top: 0, own: 'sway', ownSeconds: 3.4, turn: 9 }),
      atWork('crew-wrench', 58, {
        tall: 0.393,
        left: 76,
        top: 30,
        way: 'wander',
        seconds: 13,
        drift: 14,
        own: 'tumble',
        ownSeconds: 16,
        turn: -30,
      }),
      ...air(11, 0.9),
    ],
  },
};

export const effects: Record<string, Scene> = {
  ...jobs,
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
  'effect-petals': {
    things: many(22, (index, near) => ({
      picture: 'petal',
      size: 7 + near * 9,
      shown: 0.55 + near * 0.4,
      way: 'fall',
      seconds: 16 - near * 6 + chance(index) * 3,
      own: 'tumble',
      ownSeconds: between(index + 3, 3, 5.6),
      drift: 12 + near * 18,
      turn: between(index + 8, -80, 80),
    })),
    bands: [{ picture: 'heat', tint: 'pink', height: 24, shown: 0.2, seconds: 38 }],
  },
  'effect-lanterns': {
    things: [
      ...many(12, (index, near) => ({
        picture: 'lantern',
        size: 10 + near * near * 26,
        tall: 1.36,
        shown: 0.55 + near * 0.4,
        way: 'rise',
        seconds: 26 - near * 10 + chance(index) * 4,
        own: 'sway',
        ownSeconds: between(index + 3, 3, 5),
        drift: 3 + near * 6,
        turn: 4,
      })),
      ...night(12, 60),
    ],
    bands: [{ picture: 'heat', tint: 'amber', height: 26, shown: 0.2, seconds: 26 }],
  },
  'effect-fireworks': {
    things: [
      ...many(9, (index) => ({
        picture: `burst-${(index % 2) + 1}`,
        tint: paper[(index * 5) % 6],
        left: [8, 56, 30, 74, 2, 44, 66, 20, 84][index],
        top: [6, 12, 34, 40, 48, 2, 26, 18, 8][index],
        size: between(index + 2, 44, 84),
        shown: 1,
        way: 'stay',
        own: 'splash',
        seconds: 0,
        ownSeconds: between(index + 6, 2.6, 3.8),
        late: index * 1.37,
      })),
      ...night(10, 80),
    ],
    bands: [{ picture: 'heat', tint: 'violet', height: 30, shown: 0.2, seconds: 30 }],
  },
  'effect-aurora': {
    things: night(16, 55),
    bands: [
      { picture: 'aurora-2', tint: 'violet', height: 100, shown: 0.42, seconds: 70, back: true },
      { picture: 'aurora-1', tint: 'mint', height: 88, shown: 0.55, seconds: 46 },
      { picture: 'heat', tint: 'sky', height: 22, shown: 0.16, seconds: 40 },
    ],
  },
  'effect-hearts': {
    things: many(16, (index, near) => ({
      picture: 'heart',
      tint: (['pink', 'coral', 'pink', 'violet'] as const)[index % 4],
      size: 7 + near * 15,
      shown: 0.4 + near * 0.45,
      way: 'rise',
      seconds: 14 - near * 5 + chance(index) * 3,
      own: 'sway',
      ownSeconds: between(index + 3, 1.6, 3),
      drift: 4 + near * 8,
      turn: 14,
    })),
    bands: [{ picture: 'heat', tint: 'pink', height: 28, shown: 0.2, seconds: 30 }],
  },
  'effect-butterflies': {
    things: many(13, (index, near) => ({
      picture: `butterfly-${(index % 2) + 1}`,
      size: 14 + near * 20,
      shown: 0.7 + near * 0.3,
      way: 'wander',
      seconds: between(index, 9, 16),
      own: 'sway',
      ownSeconds: between(index + 3, 1.2, 2.4),
      drift: (index % 2 ? 1 : -1) * between(index + 6, 26, 60),
      turn: 13,
      strip: { count: 10, seconds: between(index + 1, 0.55, 0.95) },
    })),
    bands: [{ picture: 'weed', tint: 'mint', height: 20, shown: 0.2, seconds: 160 }],
  },
  'effect-fish': {
    things: [
      ...many(7, (index, near) => ({
        picture: `fish-${(index % 2) + 1}`,
        top: [14, 46, 28, 62, 6, 72, 38][index],
        size: 20 + near * 26,
        tall: 0.6,
        shown: 0.6 + near * 0.35,
        way: 'cross',
        back: index % 3 === 1,
        seconds: 26 - near * 10 + chance(index) * 6,
        own: 'sway',
        ownSeconds: between(index + 3, 2, 3.4),
        drift: 3,
        turn: 3,
        strip: { count: 10, seconds: between(index + 1, 0.8, 1.3) },
      })),
      ...many(9, (index, near) => ({
        picture: 'bubble',
        size: 4 + near * 8,
        shown: 0.5 + near * 0.3,
        way: 'rise',
        seconds: 13 - near * 4 + chance(index) * 3,
        own: 'sway',
        ownSeconds: between(index + 3, 1.6, 3),
        drift: 3 + near * 4,
      })),
    ],
    bands: [
      { picture: 'heat', tint: 'sky', height: 60, shown: 0.2, seconds: 34 },
      { picture: 'weed', tint: 'mint', height: 38, shown: 0.34, seconds: 150 },
    ],
  },
  'effect-code': {
    things: many(18, (index, near) => ({
      picture: `code-${(index % 3) + 1}`,
      tint: 'mint',
      size: 7 + near * 5,
      tall: 11,
      shown: 0.25 + near * 0.55,
      way: 'fall',
      seconds: 10 - near * 5 + chance(index) * 2.5,
    })),
  },
  'effect-notes': {
    things: many(15, (index, near) => ({
      picture: `note-${(index % 2) + 1}`,
      tint: paper[index % 6],
      size: 10 + near * 14,
      shown: 0.45 + near * 0.45,
      way: 'rise',
      seconds: 13 - near * 4 + chance(index) * 3,
      own: 'sway',
      ownSeconds: between(index + 3, 1.1, 2),
      drift: 6 + near * 9,
      turn: 16,
    })),
    bands: [
      { picture: 'wave-2', tint: 'violet', height: 24, shown: 0.22, seconds: 14 },
      { picture: 'wave-1', tint: 'pink', height: 17, shown: 0.24, seconds: 9, back: true },
    ],
  },
  'effect-thunder': {
    things: [
      // Rare and short, so that it never flickers.
      ...many(2, (index) => ({
        picture: 'bolt',
        tint: 'snow',
        left: [58, 18][index],
        top: [4, 2][index],
        size: [44, 34][index] as number,
        tall: 2.36,
        shown: 0.8,
        way: 'stay',
        own: 'shoot',
        seconds: 0,
        ownSeconds: [9, 13][index],
        late: [7, 4][index],
        turn: [6, -8][index],
      })),
      ...many(5, (index) => ({
        picture: 'cloud',
        tint: index % 2 ? 'violet' : 'sky',
        top: [6, 14, 1, 20, 10][index],
        size: [190, 130, 220, 110, 160][index] as number,
        tall: 0.5,
        shown: 0.3,
        way: 'cross',
        back: index % 2 === 1,
        seconds: 60 + index * 13,
      })),
      ...many(20, (index, near) => ({
        picture: 'drop',
        tint: 'sky',
        size: 1.5 + near * 1.6,
        tall: 9.6,
        shown: 0.22 + near * 0.42,
        way: 'fall',
        seconds: 1.3 - near * 0.6 + chance(index) * 0.25,
        turn: 11,
      })),
    ],
    bands: [{ picture: 'heat', tint: 'sky', height: 32, shown: 0.2, seconds: 30 }],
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
