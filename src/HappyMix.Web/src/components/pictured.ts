/** Which picture stands for a word: a CS2 map, a service or a role in a game. The site and the app draw them. */

export const mapNames = [
  'ancient',
  'anubis',
  'cache',
  'dust2',
  'inferno',
  'mirage',
  'nuke',
  'overpass',
  'train',
  'vertigo',
] as const;
export type MapName = (typeof mapNames)[number];

/** Services write a map as Dust II, Dust2 or de_dust2. */
export function mapOf(name: string | null | undefined): MapName | undefined {
  const plain = name
    ?.toLowerCase()
    .replace(/^de_/, '')
    .replace(/\s+ii$/, '2')
    .replaceAll(/[^a-z0-9]/g, '');
  return mapNames.find((map) => map === plain);
}

/** A vote about maps names two or more; one alone may be another thing, like a train to a festival. */
export const votesOnMaps = (options: { label: string }[]) => options.filter(({ label }) => mapOf(label)).length > 1;

export const brands = [
  'discord',
  'duolingo',
  'faceit',
  'kick',
  'snapchat',
  'steam',
  'tiktok',
  'twitch',
  'youtube',
] as const;
export type Brand = (typeof brands)[number];

/** By a service's name or its address. */
export function brandOf(text: string): Brand | undefined {
  const name = /^https?:\/\//i.test(text) && URL.canParse(text) ? new URL(text).hostname : text;
  const words = name.toLowerCase().split(/[^a-z]+/);
  return words.includes('youtu') ? 'youtube' : brands.find((brand) => words.includes(brand));
}

const roles = {
  '1': 'pos1',
  '2': 'pos2',
  '3': 'pos3',
  '4': 'pos4',
  '5': 'pos5',
  safe: 'pos1',
  mid: 'pos2',
  off: 'pos3',
  top: 'top',
  jungle: 'jungle',
  middle: 'middle',
  bottom: 'bottom',
  utility: 'utility',
} as const;
export type RolePicture = (typeof roles)[keyof typeof roles];

/** Positions in Dota 2 and lanes in League of Legends. */
export const roleOf = (role: string | null | undefined): RolePicture | undefined =>
  roles[role?.toLowerCase() as keyof typeof roles];
