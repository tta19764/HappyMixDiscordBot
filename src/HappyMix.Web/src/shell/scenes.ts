/*
 * A small moving drawing for every page, shown while the page loads and where it has nothing yet. The site (Scene.tsx)
 * and the app (its own Scene.tsx) draw them from here.
 */

/** The size every scene is drawn on; the ground is at 70. */
export const stage = { width: 120, height: 80 };

/** What a part goes through, from the start to the end and over again. Distances are in the scene's own size. */
export interface Move {
  seconds: number;
  x?: number[];
  y?: number[];
  turn?: number[];
  wide?: number[];
  tall?: number[];
  shown?: number[];
  /** Without slowing down at every step. */
  even?: boolean;
}

export const moves = {
  bob: { seconds: 1.8, y: [0, -5, 0] },
  sway: { seconds: 2.2, turn: [-7, 7, -7] },
  ring: { seconds: 1.8, turn: [0, 14, -12, 8, -4, 0, 0, 0] },
  grow: { seconds: 1.8, tall: [0.35, 1, 0.35] },
  jump: { seconds: 0.9, tall: [0.3, 1, 0.5, 0.8, 0.3] },
  write: { seconds: 2.6, wide: [0, 1, 1, 1, 0] },
  pulse: { seconds: 1.6, wide: [0.86, 1.1, 0.86], tall: [0.86, 1.1, 0.86] },
  burn: { seconds: 1.1, wide: [1, 0.92, 1.04, 1], tall: [0.94, 1.08, 0.98, 0.94] },
  ripple: { seconds: 1.8, wide: [0.3, 1.2], tall: [0.3, 1.2], shown: [0.9, 0] },
  wave: { seconds: 1.6, wide: [1, 0.84, 1], turn: [0, 2, 0] },
  spin: { seconds: 2.4, turn: [0, 360], even: true },
  slow: { seconds: 12, turn: [0, 360], even: true },
  flip: { seconds: 2, wide: [1, 0.08, 1, 0.08, 1] },
  roll: { seconds: 2.2, turn: [0, 0, 180, 180, 360], y: [0, -10, 0, 0, 0] },
  drive: { seconds: 1.2, y: [0, -1.5, 0] },
  road: { seconds: 0.9, x: [14, -14], even: true },
  drop: { seconds: 2, y: [-16, 0, -4, 0, 0, 0], shown: [0, 1, 1, 1, 1, 1] },
  fall: { seconds: 2, y: [-16, 4, 14], shown: [0, 1, 0] },
  smoke: { seconds: 2.4, y: [6, -8], shown: [1, 0] },
  slide: { seconds: 2.4, x: [-10, 10, -10] },
  back: { seconds: 2.4, x: [10, -10, 10] },
  join: { seconds: 2, x: [-7, 0, 0, -7] },
  meet: { seconds: 2, x: [7, 0, 0, 7] },
  look: { seconds: 2.6, x: [-7, 6, 2, -7], y: [-3, -4, 5, -3] },
  blink: { seconds: 1.2, shown: [0.15, 1, 0.15] },
} satisfies Record<string, Move>;
export type MoveName = keyof typeof moves;

export interface Part {
  d: string;
  move?: MoveName;
  /** The point it turns around or grows from; the middle of the scene without one. */
  at?: [x: number, y: number];
  /** How much later than the first it starts, in parts of its move. */
  late?: number;
  /** In the site's own colour. */
  bright?: boolean;
}

const ring = (x: number, y: number, r: number) =>
  `M${x} ${y - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0-${2 * r}z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}z`;
const ground = { d: 'M14 70H106' };
const person = (x: number, late: number, bright = false): Part[] => [
  { d: ring(x, 34, 7), move: 'bob', late, bright },
  { d: `M${x - 12} 70c0-14 4-22 12-22s12 8 12 22` },
];
const lines = (x: number, tops: number[], wide: number[]): Part[] =>
  tops.map((y, at) => ({ d: `M${x} ${y}h${wide[at] ?? 30}`, move: 'write', at: [x, y], late: at * 0.08, bright: !at }));
const star = 'M60 27l4.4 9.2 10 1.3-7.3 7 1.8 10L60 49.6l-8.9 4.9 1.8-10-7.3-7 10-1.3z';

export const scenes = {
  home: [
    ground,
    { d: 'M28 42L60 16 92 42M37 35v35h46V35' },
    { d: 'M53 70V52h14v18' },
    { d: box(43, 42, 8, 8), move: 'blink', bright: true },
    { d: box(69, 42, 8, 8), move: 'blink', late: 0.5, bright: true },
    { d: 'M80 32V18h6v19' },
    { d: 'M83 14c-3-3 3-5 0-9', move: 'smoke' },
  ],
  events: [{ d: 'M24 70h28M38 70V10' }, { d: 'M38 13h50l-11 12 11 12H38', move: 'wave', at: [38, 25], bright: true }],
  votes: [
    ground,
    { d: 'M28 70V44h14v26', move: 'grow', at: [35, 70] },
    { d: 'M53 70V18h14v52', move: 'grow', at: [60, 70], late: 0.3, bright: true },
    { d: 'M78 70V34h14v36', move: 'grow', at: [85, 70], late: 0.6 },
  ],
  availability: [
    { d: ring(60, 40, 28) },
    { d: 'M60 15v4M60 61v4M35 40h4M81 40h4' },
    { d: 'M60 40V22', move: 'spin', at: [60, 40], bright: true },
    { d: 'M60 40h12', move: 'slow', at: [60, 40] },
  ],
  groups: [ground, ...person(32, 0), ...person(60, 0.33, true), ...person(88, 0.66)],
  games: [
    { d: 'M36 26h48c12 0 18 10 20 24s-10 18-18 8l-6-7H40l-6 7c-8 10-20 6-18-8s8-24 20-24z', move: 'sway' },
    { d: 'M38 33v12M32 39h12', move: 'sway' },
    { d: ring(78, 43, 3), move: 'blink', bright: true },
    { d: ring(87, 35, 3), move: 'blink', late: 0.5, bright: true },
  ],
  esports: [
    { d: 'M44 14h32v18c0 10-7 17-16 17s-16-7-16-17zM44 20H32c0 12 5 17 13 18M76 20h12c0 12-5 17-13 18' },
    { d: 'M60 49v13M46 70h28M50 62h20v8H50z' },
    {
      d: 'M60 21l2.6 5.4 6 .8-4.4 4.2 1 6-5.2-2.9-5.2 2.9 1-6-4.4-4.2 6-.8z',
      move: 'pulse',
      at: [60, 30],
      bright: true,
    },
    { d: 'M20 12v8M16 16h8', move: 'blink' },
    { d: 'M100 48v8M96 52h8', move: 'blink', late: 0.5 },
  ],
  news: [
    { d: 'M26 14h58v56H26zM84 28h12v42H84' },
    { d: box(34, 22, 18, 16), move: 'blink', bright: true },
    ...lines(58, [24, 31, 38], [18, 18, 12]),
    ...lines(34, [48, 55, 62], [42, 42, 26]),
  ],
  clips: [
    { d: 'M20 12h80v48H20zM44 70h32M60 60v10' },
    { d: 'M53 25v22l19-11z', move: 'pulse', at: [60, 36], bright: true },
    { d: 'M28 53h64' },
    { d: 'M28 53h64', move: 'write', at: [28, 53], bright: true },
  ],
  people: [
    ground,
    ...person(42, 0),
    ...person(78, 0.5),
    { d: 'M52 14h16v10h-6l-4 5v-5h-6z', move: 'pulse', at: [60, 20], bright: true },
  ],
  leaderboard: [
    ground,
    { d: 'M24 70V50h24M48 70V34h24v36M72 56h24v14' },
    { d: 'M60 10l2.6 5.4 6 .8-4.4 4.2 1 6-5.2-2.9-5.2 2.9 1-6-4.4-4.2 6-.8z', move: 'bob', bright: true },
    { d: ring(36, 41, 4), move: 'bob', late: 0.3 },
    { d: ring(84, 47, 4), move: 'bob', late: 0.6 },
  ],
  coins: [
    { d: `${ring(60, 34, 22)}${ring(60, 34, 15)}`, move: 'flip', at: [60, 34], bright: true },
    { d: 'M42 64h36M42 70h36M42 64v6M78 64v6' },
  ],
  soundpad: [16, 38, 52, 30, 46, 22, 34].map((tall, at) => ({
    d: `M${27 + at * 11} ${40 - tall / 2}v${tall}`,
    move: 'jump' as const,
    at: [27 + at * 11, 40] as [number, number],
    late: (at * 0.37) % 1,
    bright: at % 3 === 1,
  })),
  me: [
    { d: 'M18 14h84v54H18z' },
    { d: 'M18 24h84' },
    { d: ring(40, 38, 8), move: 'bob', bright: true },
    { d: 'M27 60c1-8 6-11 13-11s12 3 13 11' },
    ...lines(62, [42, 50, 58], [30, 30, 18]),
  ],
  'my-games': [
    ground,
    { d: 'M42 30h32v32H42z', move: 'roll', at: [58, 46] },
    {
      d: `${ring(50, 38, 1.5)}${ring(58, 46, 1.5)}${ring(66, 54, 1.5)}${ring(66, 38, 1.5)}${ring(50, 54, 1.5)}`,
      move: 'roll',
      at: [58, 46],
      bright: true,
    },
  ],
  inventory: [
    { d: 'M38 70V38c0-8 5-13 13-13h18c8 0 13 5 13 13v32zM38 48h44M54 44v9h12v-9' },
    { d: 'M52 25v-4c0-3 2-5 5-5h6c3 0 5 2 5 5v4' },
    { d: box(24, 12, 9, 9), move: 'fall', bright: true },
    { d: 'M92 10l6 6-6 6-6-6z', move: 'fall', late: 0.5, bright: true },
  ],
  streaks: [
    {
      d: 'M60 8c4 12 22 20 22 40 0 14-10 22-22 22s-22-8-22-22c0-8 4-14 9-18 0 6 3 9 6 9 1-12 1-22 7-31z',
      move: 'burn',
      at: [60, 70],
      bright: true,
    },
    { d: 'M60 46c3 5 8 8 8 14s-4 10-8 10-8-4-8-10 5-9 8-14z', move: 'burn', at: [60, 70], late: 0.4 },
  ],
  links: [
    { d: 'M54 28H34c-7 0-12 5-12 12s5 12 12 12h20', move: 'join' },
    { d: 'M66 28h20c7 0 12 5 12 12s-5 12-12 12H66', move: 'meet' },
    { d: 'M44 40h32', move: 'blink', bright: true },
  ],
  calendar: [
    { d: 'M26 16h68v54H26zM26 30h68M42 10v12M78 10v12' },
    {
      d: 'M60 37l3.2 6.6 7.2.9-5.3 5 1.3 7.2-6.4-3.5-6.4 3.5 1.3-7.2-5.3-5 7.2-.9z',
      move: 'pulse',
      at: [60, 48],
      bright: true,
    },
    { d: 'M34 40h6M34 50h6M34 60h6M80 40h6M80 50h6M80 60h6' },
  ],
  places: [
    { d: 'M18 30l22-8 40 10 22-8v38l-22 8-40-10-22 8z' },
    { d: ring(60, 54, 12), move: 'ripple', at: [60, 54], bright: true },
    {
      d: 'M60 54c-9-11-14-17-14-26a14 14 0 1 1 28 0c0 9-5 15-14 26zM60 23a5 5 0 1 0 0 10a5 5 0 1 0 0-10',
      move: 'drop',
      bright: true,
    },
  ],
  parcels: [
    { d: 'M16 22h54v38H16zM70 34h18l14 14v12H70z', move: 'drive' },
    { d: 'M32 22v14h12V22', move: 'drive', bright: true },
    { d: `${ring(36, 62, 7)}M36 55v14M29 62h14`, move: 'spin', at: [36, 62] },
    { d: `${ring(84, 62, 7)}M84 55v14M77 62h14`, move: 'spin', at: [84, 62] },
    { d: 'M20 74h12M48 74h12M76 74h12', move: 'road' },
  ],
  anime: [
    { d: 'M24 24h72v44H24z' },
    { d: 'M60 24L46 10M60 24l14-14', move: 'sway' },
    { d: ring(48, 43, 4), move: 'blink', bright: true },
    { d: ring(72, 43, 4), move: 'blink', bright: true },
    { d: 'M54 55c4 4 8 4 12 0' },
    { d: 'M108 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', move: 'pulse', at: [108, 21], bright: true },
    { d: 'M12 46l1.6 4 4 1.6-4 1.6L12 57l-1.6-3.8-4-1.6 4-1.6z', move: 'pulse', at: [12, 51], late: 0.5 },
  ],
  settings: [
    { d: 'M20 22h80M20 42h80M20 62h80' },
    { d: 'M46 16v12', move: 'slide', bright: true },
    { d: 'M72 36v12', move: 'back', bright: true },
    { d: 'M54 56v12', move: 'slide', late: 0.3, bright: true },
  ],
  activity: [
    { d: 'M14 42h22l8-22 14 42 10-30 6 10h32' },
    { d: ring(44, 20, 4), move: 'pulse', at: [44, 20], bright: true },
    { d: ring(58, 62, 4), move: 'pulse', at: [58, 62], late: 0.3, bright: true },
    { d: ring(68, 32, 4), move: 'pulse', at: [68, 32], late: 0.6, bright: true },
  ],
  membership: [ground, ...person(46, 0), { d: 'M82 26v18M73 35h18', move: 'pulse', at: [82, 35], bright: true }],
  roles: [
    { d: 'M60 8l26 9v20c0 17-11 28-26 34-15-6-26-17-26-34V17z' },
    { d: 'M48 39l9 9 16-18', move: 'pulse', at: [60, 39], bright: true },
  ],
  logs: [{ d: 'M32 10h56v60H32z' }, ...lines(41, [22, 32, 42, 52], [38, 38, 28, 34])],
  developer: [
    { d: 'M42 22L22 40l20 18', move: 'join' },
    { d: 'M78 22l20 18-20 18', move: 'meet' },
    { d: 'M66 16L54 64', move: 'blink', bright: true },
  ],
  help: [
    { d: 'M60 24c-8-7-20-8-36-6v48c16-2 28-1 36 5 8-6 20-7 36-5V18c-16-2-28-1-36 6zM60 24v47' },
    { d: 'M72 34c0-5 10-6 11 0 0 4-5 5-5 9M78 50v1', move: 'bob', bright: true },
    ...lines(33, [32, 41, 50], [18, 18, 12]),
  ],
  notices: [
    {
      d: 'M60 14c-12 0-18 9-18 20 0 14-7 18-7 24h50c0-6-7-10-7-24 0-11-6-20-18-20zM60 8v6',
      move: 'ring',
      at: [60, 10],
    },
    { d: 'M53 64c1 4 4 6 7 6s6-2 7-6', move: 'ring', at: [60, 10], late: 0.05, bright: true },
  ],
  search: [{ d: 'M20 66h80' }, { d: `${ring(54, 34, 17)}M66 46l14 14`, move: 'look', bright: true }],
  looks: [
    { d: star, move: 'pulse', at: [60, 41], bright: true },
    { d: 'M28 16v10M23 21h10', move: 'blink' },
    { d: 'M94 52v10M89 57h10', move: 'blink', late: 0.33 },
    { d: 'M90 14v8M86 18h8', move: 'blink', late: 0.66 },
  ],
} satisfies Record<string, Part[]>;
export type SceneName = keyof typeof scenes;

/** Pages without a scene of their own, by the end of their address: on the site and in the app. */
const others: Record<string, SceneName> = {
  '': 'home',
  accounts: 'links',
  'account-links': 'links',
  'bot-settings': 'settings',
  'edit-home': 'settings',
  'edit-place': 'places',
  'edit-profile': 'me',
  'edit-streak': 'streaks',
  event: 'events',
  group: 'groups',
  'group-settings': 'groups',
  hours: 'availability',
  'member-record': 'me',
  'members-admin': 'membership',
  more: 'home',
  'new-event': 'events',
  'new-vote': 'votes',
  person: 'me',
  place: 'places',
  role: 'roles',
  'role-person': 'roles',
  sounds: 'soundpad',
};

/** The scene of a page by what follows the server in its address, like "events" or "me/accounts". */
export function sceneOf(address: string): SceneName {
  const [page = '', part = ''] = address.replace(/^\/+/, '').split('/');
  if (page === 'me' && part === 'accounts') return 'links';
  if (page === 'settings' && part) return part === 'sounds' ? 'soundpad' : 'people';
  if (page === 'people' && part) return 'me';
  return page in scenes ? (page as SceneName) : (others[page] ?? 'home');
}

/** Several parts of a page load at once: only the first of them plays the scene. */
const playing = new Map<string, symbol>();
export function takeStage(page: string) {
  if (playing.has(page)) return undefined;
  const mine = Symbol(page);
  playing.set(page, mine);
  return () => {
    if (playing.get(page) === mine) playing.delete(page);
  };
}
