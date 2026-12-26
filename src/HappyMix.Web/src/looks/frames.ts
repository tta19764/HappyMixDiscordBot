/**
 * What frames are made of: pictures on top of each other, and how each one moves. The site and the app both draw them
 * from here. All pictures are on a grid of 170, where the person's picture is the circle of 100 in the middle.
 */
export type How = 'spin' | 'swing' | 'breathe' | 'twinkle' | 'flicker';

export interface Turn {
  how: How;
  seconds: number;
  /** Where in its round it starts, so that things don't move together. */
  late?: number;
  back?: boolean;
}

export interface Layer {
  /** A file in pictures/. */
  picture: string;
  moves?: Turn[];
  /** The picture is a strip of this many moments. */
  strip?: { count: number; seconds: number };
  /** A mirror image. */
  flip?: boolean;
  /** Something small: how far it is turned from the top, how far from the middle, and its size. */
  spot?: { turn: number; away: number; size: number };
}

export const room = 170;

const glint = (turn: number, away: number, size: number, seconds: number, late: number): Layer => ({
  picture: 'glint',
  spot: { turn, away, size },
  moves: [{ how: 'twinkle', seconds, late }],
});
const light = (seconds: number): Layer => ({ picture: 'light', moves: [{ how: 'spin', seconds }] });
const swing = (seconds: number, back = false): Turn[] => [{ how: 'swing', seconds, back }];

export const frames: Record<string, Layer[]> = {
  'frame-gold': [{ picture: 'gold' }, light(6), glint(42, 56, 24, 4, 1), glint(215, 55, 16, 5, 3)],
  'frame-champion': [
    { picture: 'champion' },
    light(5),
    glint(180, 57, 30, 3.4, 0),
    glint(4, 68, 22, 4.2, 1.6),
    glint(238, 57, 18, 3.8, 2.6),
    glint(120, 56, 18, 4.6, 0.9),
  ],
  'frame-laurel': [
    { picture: 'laurel', moves: swing(5) },
    { picture: 'laurel', flip: true, moves: swing(5, true) },
    { picture: 'knot' },
    glint(62, 55, 13, 5, 1),
    glint(300, 56, 13, 6, 4),
  ],
  'frame-pixel': [{ picture: 'pixel', strip: { count: 12, seconds: 2.4 } }],
  'frame-stitch': [{ picture: 'stitch' }, { picture: 'needle', moves: [{ how: 'spin', seconds: 14 }] }],
  'frame-glow': [
    { picture: 'plasma', moves: [{ how: 'spin', seconds: 16 }] },
    { picture: 'plasma', flip: true, moves: [{ how: 'spin', seconds: 23, back: true }] },
    { picture: 'glow', moves: [{ how: 'breathe', seconds: 2.4 }] },
  ],
  'frame-spectrum': [{ picture: 'spectrum', moves: [{ how: 'spin', seconds: 7 }] }, { picture: 'gloss' }],
  'frame-fire': [{ picture: 'fire', strip: { count: 30, seconds: 2.1 } }],
  'frame-orbit': [
    { picture: 'orbit' },
    { picture: 'comet-sky', moves: [{ how: 'spin', seconds: 4.5 }] },
    { picture: 'comet-pink', moves: [{ how: 'spin', seconds: 7, late: 3 }] },
  ],
  'frame-ice': [
    { picture: 'ice' },
    light(11),
    glint(28, 60, 24, 3.6, 0),
    glint(140, 58, 18, 4.4, 1.5),
    glint(256, 60, 22, 5.2, 3.1),
  ],
  'frame-thorns': [
    { picture: 'thorns-back', moves: swing(6) },
    { picture: 'thorns', moves: swing(6, true) },
    glint(66, 57, 13, 5, 2),
    glint(236, 56, 12, 6.4, 4),
  ],
  'frame-neon': [
    { picture: 'neon-sky', moves: [{ how: 'spin', seconds: 16, back: true }] },
    {
      picture: 'neon-pink',
      moves: [
        { how: 'spin', seconds: 24 },
        { how: 'flicker', seconds: 5 },
      ],
    },
  ],
  'frame-runes': [
    { picture: 'runes-ring' },
    {
      picture: 'runes-a',
      moves: [
        { how: 'spin', seconds: 40 },
        { how: 'breathe', seconds: 2.8 },
      ],
    },
    {
      picture: 'runes-b',
      moves: [
        { how: 'spin', seconds: 40 },
        { how: 'breathe', seconds: 2.8, late: 2.8 },
      ],
    },
  ],
  'frame-sound': [{ picture: 'sound', strip: { count: 12, seconds: 1 } }],
};
