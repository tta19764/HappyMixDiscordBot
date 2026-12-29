import { type Gives, has, type Item, item, items, type Name, say, type Words } from './event';
import words from './words.json';

/** All the items of the event: what each is built of, and what it is built into. */
export type ItemKind = 'antique' | 'built' | 'part';
export const itemKinds = ['antique', 'built', 'part'] as const satisfies readonly ItemKind[];

const kindOf = ({ event, parts }: Item): ItemKind => (event ? 'antique' : parts.length > 0 ? 'built' : 'part');

const whole = (key: string) => Object.keys(items).filter((one) => item(one).parts.includes(key));
const next = new Map(Object.keys(items).map((key) => [key, whole(key)]));
/** What an item goes into, the dearest first. */
export const into = (key: string) => [...(next.get(key) ?? [])].sort((a, b) => item(b).cost - item(a).cost);

/** Everything an item can become after the next step, without what that step already tells. */
export function later(key: string): string[] {
  const found = new Set<string>();
  const look = (one: string) => {
    for (const further of next.get(one) ?? [])
      if (!found.has(further)) {
        found.add(further);
        look(further);
      }
  };
  look(key);
  return [...found];
}

/** The same part twice is one line with a number. */
export function counted(keys: readonly string[]) {
  const all = new Map<string, number>();
  for (const key of keys) all.set(key, (all.get(key) ?? 0) + 1);
  return [...all].map(([key, count]) => ({ key, count }));
}

/** What else an item needs when one of its parts is there. */
export function besides(key: string, part: string) {
  const left = [...item(key).parts];
  left.splice(left.indexOf(part), 1);
  return counted(left);
}

/** What the parts do not cover: the price of the recipe. */
export const recipeOf = (key: string) => {
  const { cost, parts } = item(key);
  return parts.length === 0 ? 0 : cost - parts.reduce((sum, part) => sum + item(part).cost, 0);
};

/** "Hyperstone ×2" */
export const times = (name: Name, count: number, language: keyof Words) =>
  `${say(name, language)}${count > 1 ? ` ×${count}` : ''}`;

/** The numbers of an item: "+25 damage". */
export const givesOf = (key: string, language: keyof Words, number: (value: number, digits?: number) => string) =>
  Object.entries(item(key).gives).map(([name, value]) =>
    (words.gives as Record<Gives, Words>)[name as Gives][language].replace(
      '{n}',
      number(value, `${value}`.split('.')[1]?.length),
    ),
  );

export interface ItemFilter {
  search: string;
  kind: ItemKind | 'all';
  /** Only what the shop has for this hero, or what the hero's winners had, with the parts of it. */
  hero: string | null;
}
export const anyItem: ItemFilter = { search: '', kind: 'all', hero: null };

/** A hero's items: those of the shop and of the winners, and all they are built of. */
export function itemsOf(hero: string) {
  const found = new Set<string>();
  const add = (key: string) => {
    if (found.has(key)) return;
    found.add(key);
    item(key).parts.forEach(add);
  };
  for (const [key, { to, by }] of Object.entries(items))
    if (to?.includes(hero) || by.some(([one]) => one === hero)) add(key);
  return found;
}

/** What fits, by kind; the dearest first, because those are what one builds towards. */
export function itemsBy({ search, kind, hero }: ItemFilter) {
  const asked = search.trim().toLowerCase();
  const own = hero && itemsOf(hero);
  const found = Object.entries(items)
    .filter(([key, { name }]) => (!own || own.has(key)) && (!asked || has(name, asked)))
    .sort(([, a], [, b]) => b.cost - a.cost);
  return itemKinds
    .filter((one) => kind === 'all' || one === kind)
    .map((one) => ({ kind: one, keys: found.filter(([, thing]) => kindOf(thing) === one).map(([key]) => key) }))
    .filter(({ keys }) => keys.length > 0);
}
