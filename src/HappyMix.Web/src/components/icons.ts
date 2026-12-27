/**
 * HappyMix's own icon set, the same shapes as DashboardIcons in the bot: a 24 px grid, 1.75 px strokes, square caps and
 * mitred joins. The second value says how that part moves on hover (see "Icon movement" in styles.css), the third its turn.
 */
type Move =
  'pop' | 'lift' | 'bob' | 'tilt' | 'ring' | 'grow' | 'wave' | 'turn' | 'slide-right' | 'slide-left' | 'draw' | 'check';
export type Shape = string | [path: string, move: Move, turn?: number];

const define = <K extends string>(shapes: Record<K, Shape[]>) => shapes;

export const shapes = define({
  // Types of places
  meal: [
    ['M5 3v5h5V3M7.5 8v13', 'tilt'],
    ['M18 21V3c-2.5 1-4 4-4 8v3h4', 'tilt'],
  ],
  drink: ['M12 13v7M8 20h8', ['M5 4h14l-7 9z', 'tilt'], 'M8 7.5h8'],
  ticket: [['M3 7h18v3.5a1.5 1.5 0 0 0 0 3V17H3v-3.5a1.5 1.5 0 0 0 0-3z', 'tilt'], 'M14 7v2M14 11v2M14 15v2'],
  museum: [['M3 9l9-5 9 5z', 'lift'], 'M5.5 9v8M10 9v8M14 9v8M18.5 9v8M3 20h18M4 17h16'],
  tree: [['M12 3l6 8h-3l4 6H5l4-6H6z', 'tilt'], 'M12 17v4'],
  suitcase: [['M4 8h16v12H4z', 'pop'], ['M9 8V4h6v4', 'lift'], 'M8 8v12M16 8v12'],
  bag: [
    ['M5 8h14l1 12H4z', 'pop'],
    ['M9 10V7a3 3 0 0 1 6 0v3', 'lift'],
  ],
  share: ['M7 11H4v9h16v-9h-3', ['M12 15V4', 'lift'], ['M8 8l4-4 4 4', 'lift']],
  cut: ['M4 5h4v4H4z', 'M4 15h4v4H4z', ['M8 8l12 9', 'tilt'], ['M8 16l12-9', 'tilt']],
  // Areas
  home: [
    ['M4 4h7v7H4z', 'pop', 0],
    ['M13 4h7v4h-7z', 'pop', 1],
    ['M13 10h7v10h-7z', 'pop', 2],
    ['M4 13h7v7H4z', 'pop', 3],
  ],
  plan: [
    'M4 6h16v14H4z',
    'M4 10h16',
    ['M8 3v4', 'lift', 0],
    ['M16 3v4', 'lift', 1],
    ['M8.5 15l2.5 2.5 4.5-5', 'check'],
  ],
  groups: [
    ['M10 3h4v4h-4z', 'bob', 1],
    ['M3 7h4v4H3z', 'bob', 0],
    ['M17 7h4v4h-4z', 'bob', 2],
    'M8 14v-4h8v4',
    'M2 20v-6h20v6',
  ],
  games: [['M3 8h18v9H3zM7 10.5v4M5 12.5h4M15 11.5h1M18 13.5h1', 'tilt']],
  server: [['M6 5h4v4H6z', 'bob', 0], 'M4 19v-6h8v6', ['M15 7h4v4h-4z', 'bob', 1], 'M14 19v-5h7v5'],
  me: [['M12 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8z', 'bob'], 'M4 21c1-4 4-6 8-6s7 2 8 6'],
  admin: [
    ['M4 7h9M17 7h3', 'slide-left'],
    ['M13 4v6', 'slide-right'],
    ['M4 17h3M11 17h9', 'slide-right'],
    ['M7 14v6', 'slide-left'],
  ],
  other: [
    ['M5 5h5v5H5z', 'pop', 0],
    ['M14 5h5v5h-5z', 'pop', 1],
    ['M5 14h5v5H5z', 'pop', 2],
    ['M16.5 13.5v6M13.5 16.5h6', 'turn'],
  ],
  // Pages and cards
  calendar: [
    'M4 6h16v14H4z',
    'M4 10h16',
    ['M8 3v4M16 3v4', 'lift'],
    ['M12 12.5l.9 1.7 1.9.3-1.4 1.3.3 1.9-1.7-.9-1.7.9.3-1.9-1.4-1.3 1.9-.3z', 'pop'],
  ],
  flame: [
    ['M12 3l5 6v3l2-2v6l-4 5H9l-4-5v-4l2-2 1 2h1V7z', 'grow'],
    ['M12 21l-2-3 2-4 2 4z', 'lift'],
  ],
  flag: ['M6 3v18', ['M6 5h12l-2.5 4 2.5 4H6', 'draw']],
  globe: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M3 12h18', ['M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', 'draw']],
  parcel: ['M4 8l8-4 8 4v9l-8 4-8-4z', ['M4 8l8 4 8-4M12 12v9', 'draw'], ['M8 6l8 4v3', 'lift']],
  truck: [['M2 6h12v10H2zM14 9h4l4 4v3h-8z', 'slide-right'], 'M5 17h3v3H5zM16 17h3v3h-3z'],
  availability: [
    'M4 6h16v14H4z',
    'M4 10h16',
    ['M8 3v4', 'lift', 0],
    ['M16 3v4', 'lift', 1],
    ['M8 14h3M13 14h3M8 17h3', 'draw'],
  ],
  events: ['M6 21V3', ['M6 4h12l-3 4 3 4H6', 'wave']],
  votes: ['M4 20h16', ['M6 20v-8h3v8', 'grow', 0], ['M11 20V6h3v14', 'grow', 1], ['M16 20v-5h3v5', 'grow', 2]],
  leaderboard: [
    ['M9 20V8h6v12', 'grow', 1],
    ['M3 20v-7h6', 'grow', 0],
    ['M15 20v-4h6v4', 'grow', 2],
    'M2 20h20',
    ['M12 4v1', 'lift', 3],
  ],
  coin: [
    [
      'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M14.8 9.2c-.5-.8-1.5-1.2-2.8-1.2-1.6 0-2.8.8-2.8 1.9s1.1 1.6 2.8 1.9 2.8.9 2.8 2-1.2 2-2.8 2c-1.3 0-2.4-.5-2.9-1.4M12 6.5v1.5M12 16v1.5',
      'turn',
    ],
  ],
  sound: ['M4 9h4l5-4v14l-5-4H4z', ['M16 9a4 4 0 0 1 0 6', 'draw', 0], ['M18.5 6.5a8 8 0 0 1 0 11', 'draw', 2]],
  news: ['M4 5h12v14H4z', 'M16 9h4v10h-4', ['M7 9h6', 'draw', 0], ['M7 12h6', 'draw', 1], ['M7 15h4', 'draw', 2]],
  trophy: [['M7 4h10v6a5 5 0 0 1-10 0zM7 6H4v3h3M17 6h3v3h-3', 'tilt'], 'M12 15v4', 'M8 20h8'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', ['M8.5 12l2.5 2.5 4.5-5', 'check']],
  star: [['M12 3.5l2.6 5.6 6 .7-4.4 4.2 1.1 6L12 17l-5.3 3 1.1-6-4.4-4.2 6-.7z', 'pop']],
  headphones: ['M4 15v-3a8 8 0 0 1 16 0v3', ['M4 14h4v6H4z', 'pop', 0], ['M16 14h4v6h-4z', 'pop', 1]],
  clips: ['M3 5h18v12H3z', 'M8 21h8', ['M10 8v6l5-3z', 'pop']],
  points: ['M12 2.5l8 4.7v9.6l-8 4.7-8-4.7V7.2z', ['M12 16.5V8M8.5 11.5L12 8l3.5 3.5', 'lift']],
  backpack: [
    ['M6 8a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v12H6zM9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1M6 12h12M10 12v2h4v-2', 'tilt'],
  ],
  settings: [
    ['M4 7h9M17 7h3', 'slide-left'],
    ['M13 4v6', 'slide-right'],
    ['M4 17h3M11 17h9', 'slide-right'],
    ['M7 14v6', 'slide-left'],
  ],
  activity: [['M4 20V10', 'grow', 0], ['M10 20V4', 'grow', 1], ['M16 20v-7', 'grow', 2], 'M22 20H2'],
  newcomer: [
    ['M10 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8', 'bob'],
    'M3 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1',
    ['M19 7v6M16 10h6', 'pop', 1],
  ],
  links: [['M10 7H5v10h5', 'slide-right'], ['M14 7h5v10h-5', 'slide-left'], 'M8 12h8'],
  logs: ['M5 4h14v16H5z', ['M8 8h8', 'draw', 0], ['M8 12h8', 'draw', 1], ['M8 16h5', 'draw', 2]],
  code: [['M8 7l-5 5 5 5', 'slide-left'], ['M16 7l5 5-5 5', 'slide-right'], 'M14 4l-4 16'],
  cake: [
    'M4 21h16',
    'M5 21v-7h14v7',
    'M5 17c2 1 4 1 7 0s5-1 7 0',
    'M12 14v-3',
    ['M12 8c-1-1-1-2 0-3c1 1 1 2 0 3z', 'tilt'],
  ],
  voice: [['M10 4h4v9h-4z', 'bob'], 'M6 11v2a6 6 0 0 0 12 0v-2', 'M12 19v2'],
  stats: [['M3 12h4l2-5 4 10 2-5h6', 'draw']],
  // Controls
  search: [['M5 5h10v10H5zM15 15l5 5', 'tilt']],
  ghost: [['M5 21V11a7 7 0 0 1 14 0v10l-3.5-2.5L12 21l-3.5-2.5z', 'lift'], 'M9.5 11h.01M14.5 11h.01'],
  map: ['M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z', ['M9 3v15M15 6v15', 'draw']],
  bolt: [['M13 3L5 14h6l-1 7 9-11h-6z', 'pop']],
  door: ['M4 21h16M7 21V3h10v18', ['M14 12h.01', 'pop']],
  locker: ['M5 3h14v18H5zM12 3v18', ['M9.5 12h.01M14.5 12h.01', 'pop']],
  whole: ['M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5'],
  eye: ['M2 12c3-4.5 6-7 10-7s7 2.5 10 7c-3 4.5-6 7-10 7s-7-2.5-10-7z', ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'pop']],
  lineup: ['M4 20h16', ['M5 17C7 6 15 4 19 11', 'draw'], ['M17 11h4v4h-4z', 'pop']],
  emf: ['M7 3h10v18H7z', 'M10 17h4', ['M10 13V9', 'pop', 0], ['M12 13V7', 'pop', 1], ['M14 13V6', 'pop', 2]],
  dots: [
    ['M5 5h.01M12 5h.01M19 5h.01', 'pop', 0],
    ['M5 12h.01M12 12h.01M19 12h.01', 'pop', 1],
    ['M5 19h.01M12 19h.01M19 19h.01', 'pop', 2],
  ],
  uv: ['M7 21v-8l-2-3M17 21v-6l2-4', ['M8 12V5M11 12V3M14 12V4M17 13V7', 'pop'], 'M7 21h10'],
  freezing: [['M12 3v18M4 7.5l16 9M20 7.5l-16 9', 'turn'], 'M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5'],
  orb: [['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'pop'], 'M4 12h1M19 12h1M12 4v1M12 19v1'],
  writing: ['M5 3h14v18H5z', ['M8.5 8h7M8.5 12h7M8.5 16h4', 'draw']],
  spiritbox: ['M4 8h16v12H4z', ['M8 8l8-5', 'ring'], 'M7 12h5M7 16h5M16.5 14h.01'],
  // Kinds of rooms and places
  bed: ['M3 5v15M3 17h18v3M21 17v-5H3', ['M6 8h5v4H6z', 'bob']],
  cup: ['M5 9h11v11H5zM16 11h4v5h-4', ['M8 6V3M12.5 6V3', 'lift']],
  drop: [['M12 3l6 8.5a6.8 6.8 0 1 1-12 0z', 'bob'], 'M9.5 15.5a2.5 2.5 0 0 0 2.5 2.5'],
  desk: ['M3 14h18M5 14v6M19 14v6', ['M7 4h10v7H7zM12 11v3', 'pop']],
  crate: ['M4 5h16v15H4zM4 10h16', ['M10 14h4', 'pop']],
  stairs: [['M3 20h5v-5h5v-5h5V5h3', 'draw']],
  'stairs-up': ['M3 21h5v-4h5v-4h5V9h3', ['M4 12l8-8M6.5 4H12v5.5', 'lift']],
  'stairs-down': ['M3 21h5v-4h5v-4h5V9h3', ['M12 4l-8 8M4 6.5V12h5.5', 'bob']],
  corridor: ['M4 3v18M20 3v18', ['M12 18V7M8.5 10.5L12 7l3.5 3.5', 'lift']],
  house: ['M5 11v9h14v-9', ['M2.5 12L12 4l9.5 8', 'lift'], 'M10 20v-5h4v5'],
  barn: ['M4 21V10l4-6h8l4 6v11z', ['M8 21v-8h8v8M8 13l8 8M16 13l-8 8', 'pop']],
  tent: ['M2 20L12 4l10 16z', ['M12 12l-4 8h8z', 'pop']],
  lighthouse: ['M8 21l2-12h4l2 12zM9 15h6', 'M9 9V5h6v4z', ['M5 4L2 3M5 8L2 9M19 4l3-1M19 8l3 1', 'pop']],
  bars: ['M4 4h16v16H4z', ['M8 4v16M12 4v16M16 4v16', 'draw']],
  school: ['M2 9l10-5 10 5-10 5z', 'M6 11.5V17c3.5 3 8.5 3 12 0v-5.5', ['M22 9v7', 'bob']],
  hospital: ['M4 4h16v16H4z', ['M12 8v8M8 12h8', 'pop']],
  rooms: ['M4 4h16v16H4z', ['M4 11h7M11 4v9M11 17v3M15 13h5', 'draw']],
  floors: [['M12 3l9 4.5-9 4.5-9-4.5z', 'lift'], 'M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5'],
  help: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
    ['M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7', 'bob'],
    'M12 16.5h.01',
  ],
  bin: [['M4 7h16M9 7V4h6v3', 'lift'], 'M6 7l1 14h10l1-14M10 11v6M14 11v6'],
  picture: ['M3 5h18v14H3z', ['M3 16l5-5 5 5 3-3 5 5', 'draw'], 'M15.5 9h.01'],
  bell: [['M6 17v-7a6 6 0 0 1 12 0v7M4 17h16', 'ring'], 'M10 20h4'],
  pin: [['M9 4h6M10 4v6l-3 4h10l-3-4V4', 'lift'], 'M12 14v7'],
  switch: ['M8 9l4-4 4 4', 'M8 15l4 4 4-4'],
  more: ['M5 12h1', 'M11.5 12h1', 'M18 12h1'],
  chevron: ['M6 9l6 6 6-6'],
  next: [['M9 6l6 6-6 6', 'slide-right']],
  pause: [
    ['M9 6v12', 'pop', 0],
    ['M15 6v12', 'pop', 1],
  ],
  play: [['M8 5l11 7-11 7z', 'pop']],
  previous: [['M15 6l-6 6 6 6', 'slide-left']],
  up: ['M6 15l6-6 6 6'],
  grip: ['M9 6h1', 'M15 6h1', 'M9 12h1', 'M15 12h1', 'M9 18h1', 'M15 18h1'],
  check: [['M5 12l5 5 9-10', 'draw']],
  lock: ['M5 11h14v9H5z', ['M8 11V8a4 4 0 0 1 8 0v3', 'lift']],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  plus: [['M12 5v14M5 12h14', 'pop']],
  minus: ['M5 12h14'],
  copy: ['M4 4h11v3M4 4v11h3', ['M9 9h11v11H9z', 'lift']],
  pencil: [['M4 20h4L19 9l-4-4L4 16zM13 7l4 4', 'tilt']],
  monitor: ['M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'],
  sun: ['M9 9h6v6H9z', ['M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2 2M16.4 16.4l2 2M5.6 18.4l2-2M16.4 7.6l2-2', 'pop']],
  moon: [['M14 3h-1a9 9 0 0 0 0 18h1a9 9 0 0 0 7-4 8 8 0 0 1-7-14z', 'tilt']],
  external: ['M17 14v6H4V7h6', ['M14 4h6v6M20 4l-9 9', 'lift']],
  logout: ['M13 4H5v16h8', ['M10 12h10M17 9l3 3-3 3', 'slide-right']],
  refresh: [['M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', 'tilt']],
});

/** Dota 2's own icons of the positions 1 to 5, as pictures (assets/roles); the first three also stand for the lanes. */
export type RoleIcon = 'pos1' | 'pos2' | 'pos3' | 'pos4' | 'pos5';
export const isRole = (name: IconName): name is RoleIcon => !(name in shapes);

export type IconName = keyof typeof shapes | RoleIcon;
