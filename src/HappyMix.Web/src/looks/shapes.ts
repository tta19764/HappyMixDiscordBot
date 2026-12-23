/** Frames drawn as paths, on a grid of 124 where the picture is the circle of radius 50 in the middle. */
export const size = 124;
const middle = size / 2;

/** Little squares of a grid that are inside the shape, as one path for each color. */
function squares(step: number, colorAt: (x: number, y: number) => number, colors: number, reach = middle) {
  const paths = Array.from({ length: colors }, () => '');
  for (let y = middle - reach; y < middle + reach; y += step)
    for (let x = middle - reach; x < middle + reach; x += step) {
      const color = colorAt(x + step / 2 - middle, y + step / 2 - middle);
      if (color >= 0) paths[color] += `M${x} ${y}h${step}v${step}h-${step}z`;
    }
  return paths;
}

/** Two colors that meet on the diagonal, mixed where they do. */
export const pixels = squares(
  4,
  (x, y) => {
    const away = Math.hypot(x, y);
    if (away < 49 || away > 59) return -1;
    const mixed = Math.abs(x + y) < 26 && (Math.round((x + 62) / 4) + Math.round((y + 62) / 4)) % 2 === 0;
    return mixed === x + y > 0 ? 0 : 1;
  },
  2,
);

/** Always the same "random" number from 0 to 1. */
const noise = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
};

/** Three moments of a fire that burns higher at the top: yellow inside, then orange and red. */
export const flames = [0, 1, 2].map((moment) =>
  squares(
    4,
    (x, y) => {
      const away = Math.hypot(x, y) - 48;
      const column = Math.round((x + 80) / 4);
      const up = Math.max(0, -y / 50);
      const height = 5 + noise(column + moment * 50) * (6 + 16 * up);
      if (away < 0 || away > height) return -1;
      return away < height * 0.35 ? 0 : away < height * 0.7 ? 1 : 2;
    },
    3,
    84,
  ),
);

/** The leaves of one side of a wreath: how far each is turned from the bottom, and whether it points inwards. */
export const leaves = Array.from({ length: 9 }, (_, index) => ({ turn: 12 + index * 15.5, inwards: index % 2 === 1 }));
export const leaf = 'M0 0C4-5 11-5 16 0C11 5 4 5 0 0Z';

/** Sharp pieces of ice, longer in some places. */
export const ice = [0, 1].map((side) =>
  Array.from({ length: 24 }, (_, index) => {
    const turn = ((index + side * 0.5) * Math.PI) / 12;
    const far = (side ? 55 : 57) + noise(index + side * 40) * 6;
    const at = (away: number, by: number) =>
      `${(middle + Math.sin(turn + by) * away).toFixed(1)} ${(middle - Math.cos(turn + by) * away).toFixed(1)}`;
    return `M${at(50, -0.13)}L${at(far, 0)}L${at(50, 0.13)}z`;
  }).join(''),
);

/** Two stems that wind around each other, and the thorns on them. */
const stem = (phase: number) =>
  `M${Array.from({ length: 72 }, (_, index) => {
    const turn = (index * Math.PI) / 36;
    const away = 54.5 + Math.sin(turn * 9 + phase) * 3;
    return `${(middle + Math.sin(turn) * away).toFixed(1)} ${(middle - Math.cos(turn) * away).toFixed(1)}`;
  }).join('L')}z`;
export const stems = [stem(0), stem(Math.PI)] as const;
export const thorns = Array.from({ length: 18 }, (_, index) => {
  const turn = (index * Math.PI) / 9;
  const at = (away: number, by: number) =>
    `${(middle + Math.sin(turn + by) * away).toFixed(1)} ${(middle - Math.cos(turn + by) * away).toFixed(1)}`;
  return `M${at(55, -0.04)}L${at(62, 0.05)}L${at(55, 0.06)}z`;
}).join('');

/** Signs of an alphabet that doesn't exist, around the point 0, 0. */
export const runes = [
  'M-3-6V6M-3-5L4-1L-3 2',
  'M0-6V6M-4-3L4 3',
  'M-4 6L0-6L4 6M-2 1H2',
  'M-3-6V6M3-6V6M-3 0L3-3',
  'M-4-4L0 0L4-4M0 0V6',
  'M0-6L4 0L0 6L-4 0z',
  'M-3-6V6L4 1L-3-3',
  'M-4-6L4 6M4-6L-4 6',
  'M-3 6V-6L4-2L-3 2L4 6',
  'M-4 0L0-6L4 0M0-6V6',
  'M-4-6H4L-4 6H4',
  'M0-6V6M0-2L4-6M0-2L-4-6',
  'M-3-6V6H4M-3 0H2',
  'M-4-2L0 2L4-2M-4 3L0 6L4 3',
  'M3-6L-3-1L3 1L-3 6',
  'M0-6V6M0-6L4-3L0 0',
];

/** A star around the point 0, 0. */
export const star = `M${Array.from({ length: 10 }, (_, index) => {
  const [away, turn] = [index % 2 ? 3 : 7, (index * Math.PI) / 5];
  return `${(Math.sin(turn) * away).toFixed(2)} ${(-Math.cos(turn) * away).toFixed(2)}`;
}).join('L')}Z`;

/** Bars of an equalizer around the picture, in three groups that take turns growing. */
export const bars = [0, 1, 2].map((group) =>
  Array.from({ length: 16 }, (_, index) => {
    const turn = ((index * 3 + group) * Math.PI) / 24;
    const far = 56 + noise(index * 3 + group) * 5;
    const at = (away: number) =>
      `${(middle + Math.sin(turn) * away).toFixed(1)} ${(middle - Math.cos(turn) * away).toFixed(1)}`;
    return `M${at(52)}L${at(far)}`;
  }).join(''),
);
