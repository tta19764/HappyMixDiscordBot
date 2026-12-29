import type { CrewJob, WikiData, WikiItem, WikiText } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';

export type Part = 'jobs' | 'items' | 'afflictions' | 'creatures' | 'garden' | 'ruins' | 'submarines';
export const parts: Part[] = ['jobs', 'items', 'afflictions', 'creatures', 'garden', 'ruins', 'submarines'];
export type EntryKind = 'talent' | 'item' | 'affliction' | 'creature' | 'submarine';

/** What is open, like "item:steel". */
export type Key = `${EntryKind}:${string}`;
export const keyOf = (kind: EntryKind, id: string): Key => `${kind}:${id}`;

export const kinds = ['medical', 'weapon', 'equipment', 'diving', 'material', 'electrical', 'alien', 'misc'] as const;
export type ItemKind = (typeof kinds)[number] | 'all';

export interface WikiFilter {
  find: string;
  kind: ItemKind;
  /** Only what came with Home & Harbor. */
  dlc: boolean;
}

/** The crew's jobs are written another way in the game's files. */
export const jobOf = (id: string): CrewJob =>
  id === 'securityofficer' ? 'securityOfficer' : id === 'medicaldoctor' ? 'medicalDoctor' : (id as CrewJob);

const by = <T extends { id: string }>(list: T[]) => new Map(list.map((one) => [one.id, one]));

/** Everything by its id, and the links that go the other way. */
export function openWiki(data: WikiData) {
  const items = by(data.items);
  const talents = by(data.talents);
  const afflictions = by(data.afflictions);
  const creatures = by(data.creatures);
  const places = new Map(
    data.jobs.flatMap((job) =>
      job.trees.flatMap((tree) => tree.steps.flatMap(({ of }) => of.map((id) => [id, { job, tree }] as const))),
    ),
  );
  const has = (parts: WikiItem['into'], id: string) => parts.some(({ of }) => of.includes(id));
  return {
    ...data,
    item: (id: string) => items.get(id),
    talent: (id: string) => talents.get(id),
    affliction: (id: string) => afflictions.get(id),
    creature: (id: string) => creatures.get(id),
    /** How it grows, when it is something one plants. */
    plant: (id: string) => data.plants.find((one) => one.id === id),
    submarine: (id: string) => data.submarines.find((one) => one.id === id),
    /** Whose talent it is. */
    placeOf: (talent: string) => places.get(talent),
    usedIn: (id: string) =>
      data.items.filter(({ made }) => made.some(({ from }) => has(from, id))).map((one) => one.id),
    madeFrom: (id: string) => data.items.filter(({ into }) => has(into, id)).map((one) => one.id),
    taughtBy: (id: string) => data.talents.filter(({ recipes }) => recipes.includes(id)).map((one) => one.id),
    droppedBy: (id: string) => data.creatures.filter(({ loot }) => loot.includes(id)).map((one) => one.id),
    cures: (id: string) => data.afflictions.filter(({ cures }) => cures.includes(id)).map((one) => one.id),
  };
}
export type Wiki = ReturnType<typeof openWiki>;

const general = ['outpost', 'city', 'research', 'military', 'mine'];

/** Where an item comes from, as rows of a name and lines; what it is grown from is left to links. */
export function sourcesOf({ id, where }: WikiItem, t: (key: TextKey, ...values: (string | number)[]) => string) {
  if (!where) return [];
  const { stores, level, trust, plant, ores, loot, seeds } = where;
  const words = (start: string, ids: string[]) => ids.map((one) => t(`Baro_W${start}_${one}` as TextKey)).join(', ');
  const rows: [string, string[]][] = [];
  if (stores.length > 0) {
    const everywhere = general.every((shop) => stores.includes(shop));
    const shops = everywhere ? ['any', ...stores.filter((shop) => !general.includes(shop))] : stores;
    const lines = [words('Store', shops)];
    if (level !== null) lines.push(t('Baro_WLevel', level));
    if (trust) lines.push(t('Baro_WTrust'));
    rows.push([t('Baro_WShops'), lines]);
  }
  if (ores.length > 0) {
    // Biomes with the same places share a line.
    const lines = new Map<string, string[]>();
    for (const { biome, places } of ores) {
      const at = words('Place', places);
      lines.set(at, [...(lines.get(at) ?? []), biome]);
    }
    rows.push([
      t(plant ? 'Baro_WWild' : 'Baro_WOre'),
      [...lines].map(([at, biomes]) => `${words('Biome', biomes.length === 5 ? ['all'] : biomes)}: ${at}`),
    ]);
  }
  if (loot.length > 0) rows.push([t('Baro_WChests'), [words('Loot', loot)]]);
  if (seeds.includes(id)) rows.push([t('Baro_WGarden'), [t('Baro_WAgain')]]);
  return rows.map(
    ([name, lines]) => [name, lines.map((line) => line.charAt(0).toUpperCase() + line.slice(1))] as const,
  );
}

/** Apostrophes and ё are typed in many ways. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’ʼ`]/g, '')
    .replaceAll('ё', 'е');
/** All three languages of a text, ready to search in; kept, since every letter typed asks for all of them again. */
const ready = new WeakMap<WikiText, string>();
function three(text: WikiText) {
  let known = ready.get(text);
  if (known === undefined) {
    known = plain(`${text.en} ${text.uk} ${text.ru}`);
    ready.set(text, known);
  }
  return known;
}

/** Submarines are called the same in every language. */
const nameOf = ({ name }: { name: string }): WikiText => ({ en: name, uk: name, ru: name });

/** What fits the search in every part: names in any language, and what is written about them. */
export function search(wiki: WikiData, { find, kind, dlc }: WikiFilter) {
  const words = plain(find).split(/\s+/).filter(Boolean);
  const fits = (...texts: (WikiText | null | undefined)[]) => {
    const text = texts.map((one) => (one ? three(one) : '')).join(' ');
    return words.every((word) => text.includes(word));
  };
  const first = plain(find).trim();
  /** Names that begin with it, then other names, then those that only mention it. */
  const rank = (name: WikiText) => {
    const names = [name.en, name.uk, name.ru].map(plain);
    return names.some((one) => one.startsWith(first)) ? 0 : names.some((one) => one.includes(first)) ? 1 : 2;
  };
  const sorted = <T extends { name: WikiText }>(list: T[]) =>
    first ? list.toSorted((one, other) => rank(one.name) - rank(other.name)) : list;
  const fresh = (one: { dlc: boolean }) => !dlc || one.dlc;
  const things = new Map(wiki.items.map((one) => [one.id, one]));
  return {
    // Talents come with the game itself, none with the expansion.
    talents: dlc ? [] : sorted(wiki.talents.filter(({ name, text }) => fits(name, text))),
    items: sorted(wiki.items.filter((one) => fresh(one) && (kind === 'all' || one.kind === kind) && fits(one.name))),
    afflictions: sorted(wiki.afflictions.filter((one) => fresh(one) && fits(one.name, one.text))),
    creatures: sorted(
      wiki.creatures.filter((one) => fresh(one) && fits(one.name, one.text, ...one.advice.map(({ text }) => text))),
    ),
    plants: wiki.plants.filter(({ id, text, fruits }) => {
      const names = [id, ...fruits.map(({ item }) => item)].map((one) => things.get(one)?.name);
      return (!dlc || things.get(id)?.dlc) && fits(text, ...names);
    }),
    garden: dlc ? [] : wiki.garden.filter(({ name, steps }) => fits(name, ...steps)),
    // The guide to alien ruins stays in its own order.
    ruins: dlc ? [] : wiki.ruins.filter(({ name, steps }) => fits(name, ...steps)),
    submarines: wiki.submarines
      .filter((one) => fresh(one) && fits(nameOf(one), ...one.advice.map(({ text }) => text)))
      .toSorted(
        (one, other) =>
          (first ? rank(nameOf(one)) - rank(nameOf(other)) : 0) ||
          Number(one.kind === 'shuttle') - Number(other.kind === 'shuttle') ||
          one.tier - other.tier ||
          one.price - other.price,
      ),
  };
}
export type Found = ReturnType<typeof search>;
export const countOf = (found: Found, part: Part) =>
  part === 'garden'
    ? found.plants.length + found.garden.length
    : (part === 'jobs' ? found.talents : found[part]).length;

/** Where to go when the open part has nothing: the first one that has. */
export const partWith = (found: Found, open: Part) =>
  countOf(found, open) > 0 ? open : (parts.find((part) => countOf(found, part) > 0) ?? open);
