import {
  type Augment,
  type Build,
  type FirstSouvenir,
  type Hero,
  has,
  heroOf,
  isFor,
  item,
  items,
  type Run,
  souvenirs,
  type Trouble,
} from './event';

/**
 * What a hero should look for next, without what is already there. Nobody counts how items win together, so the order is
 * that of the build; an item that something bought goes into comes first, because it costs only the rest.
 */
export const places = 6;

const partsOf = (key: string) => item(key).parts.map((part) => part.key);

/** What of the owned items goes into another one, and what they were worth. */
function madeFrom(key: string, owned: readonly string[]) {
  const needed = partsOf(key);
  const from: string[] = [];
  let saved = 0;
  for (const have of owned) {
    // Kaya and Sange goes into Trident, which is made of the same two.
    const pieces = needed.includes(have) ? [have] : partsOf(have);
    if (have === key || pieces.length === 0 || !pieces.every((piece) => needed.includes(piece))) continue;
    for (const piece of pieces) needed.splice(needed.indexOf(piece), 1);
    from.push(have);
    saved += item(have).cost;
  }
  return { from, pay: Math.max(0, item(key).cost - saved) };
}

const isInside = (key: string, owned: readonly string[]) =>
  owned.some((other) => madeFrom(other, [key]).from.length > 0);

/** An item that went into another one is no longer carried. */
export const carried = (bought: readonly string[]) => bought.filter((key) => !isInside(key, bought));

const bootsIn = (owned: readonly string[]) => owned.find((key) => item(key).boots);

export interface Wanted {
  key: string;
  /** How many of the winners had it, in percent, and by which stage. */
  share: number;
  stage: number;
  cost: number;
  /** What is left to pay when the items in `from` go into it. */
  pay: number;
  from: string[];
  /** The cheap boots that must go: only one pair counts. */
  instead?: string;
}

/** The items of the build to look for, the next one first. */
export function itemsNext(build: Build, bought: readonly string[]): Wanted[] {
  const owned = carried(bought);
  const boots = bootsIn(owned);
  const wanted = build.items.flatMap(({ item: key, share, stage }): Wanted[] => {
    if (bought.includes(key) || isInside(key, owned)) return [];
    const { cost, boots: isBoots } = item(key);
    const { from, pay } = madeFrom(key, owned);
    const instead = isBoots && boots && !from.includes(boots) ? boots : undefined;
    // The first boots are only a start, but nobody buys a second dear pair.
    if (instead && item(instead).cost * 2 >= cost) return [];
    return [{ key, share, stage, cost, pay, from, instead }];
  });
  let free = places - owned.length;
  return [...wanted.filter(({ from }) => from.length > 0), ...wanted.filter(({ from }) => from.length === 0)].filter(
    ({ from, instead }) => from.length > 0 || instead || free-- > 0,
  );
}

/** Which item of the build a purchase goes into. */
export const goesInto = (key: string, build: Build) =>
  build.items.find((step) => partsOf(step.item).includes(key))?.item;

/** Cheap things for the first shops. Once the build has begun, only its own parts are worth it. */
export function firstBuys(build: Build, bought: readonly string[]) {
  const owned = carried(bought);
  const begun = build.items.some(({ item: key }) => bought.includes(key));
  const next = new Set(itemsNext(build, bought).map(({ key }) => key));
  return build.first.flatMap(({ item: key }) => {
    if (bought.includes(key) || isInside(key, owned) || (item(key).boots && bootsIn(owned))) return [];
    const into = goesInto(key, build);
    const useful = into !== undefined && next.has(into);
    return begun && !useful ? [] : [{ key, into: useful ? into : undefined }];
  });
}

/** What helps in a trouble that nothing bought helps with yet. No item is told twice. */
export function swapsFor(build: Build, bought: readonly string[]): { trouble: Trouble; key: string }[] {
  const boots = bootsIn(carried(bought));
  const told = new Set(build.items.map((step) => step.item));
  return build.swaps.flatMap(({ trouble, items: list }) => {
    if (list.some((key) => bought.includes(key))) return [];
    const key = list.find((one) => !told.has(one) && !(boots && item(one).boots));
    if (!key) return [];
    told.add(key);
    return [{ trouble, key }];
  });
}

export const souvenirsNext = (hero: Hero, { souvenirs: own }: Pick<Run, 'souvenirs'>): FirstSouvenir[] =>
  hero.souvenirs.filter(({ key }) => !own.includes(key));

export const augmentKey = ({ skill, what }: Augment) => `${skill}.${what}`;

/** The augments that are not there yet, each with the item that holds it: a bought one if it can. */
export const augmentsNext = (hero: Hero, { augments, bought }: Pick<Run, 'augments' | 'bought'>) => {
  const owned = carried(bought[hero.key] ?? []);
  return hero.augments
    .filter((one) => !(augments[hero.key] ?? []).includes(augmentKey(one)))
    .map((one) => ({ ...one, holder: one.into.find((key) => owned.includes(key)) ?? one.into[0] }));
};

/** What the pickers offer: everything that is not there yet, found by its name in any language. */
export function itemsToAdd(run: Run, search: string) {
  const asked = search.trim().toLowerCase();
  const bought = run.bought[run.hero] ?? [];
  return Object.keys(items).filter((key) => !bought.includes(key) && (!asked || has(item(key).name, asked)));
}

export function souvenirsToAdd(run: Run, search: string) {
  const asked = search.trim().toLowerCase();
  const order = heroOf(run.hero).souvenirs.map(({ key }) => key);
  const place = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return souvenirs
    .filter(
      (one) =>
        !run.souvenirs.includes(one.key) &&
        isFor(one, run.hero) &&
        (!asked || has(one.name, asked) || has(one.text, asked)),
    )
    .sort((a, b) => place(a.key) - place(b.key));
}
