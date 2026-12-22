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
