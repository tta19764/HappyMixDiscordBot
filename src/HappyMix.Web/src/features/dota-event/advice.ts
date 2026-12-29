import type { Text } from '@/lib/textKey';
import {
  type Augment,
  augmentKey,
  type Build,
  type BuildItem,
  type Changed,
  type FirstSouvenir,
  type Hero,
  has,
  heroOf,
  isFor,
  item,
  items,
  ownAugments,
  type Run,
  say,
  skillAugments,
  souvenirOf,
  souvenirs,
  type Trouble,
  type Words,
} from './event';

/**
 * What a hero should look for next, without what is already there. The build is what most winners had, changed by the
 * souvenirs one has: it tells what winners bought, not what made them win. The order is that of the build; an item that
 * something bought goes into comes first, because it costs only the rest.
 */
export const places = 6;
const mostAugments = 8;
/** A smaller difference, in percent, is not worth telling. */
const least = 5;

const odds = (percent: number) => {
  const part = Math.min(0.998, Math.max(0.002, percent / 100));
  return Math.log(part / (1 - part));
};

/** How many winners have a thing with these souvenirs: each one moves the odds as far as it does alone. */
function changed<Thing extends { share: number }>(thing: Thing, shares: [string, number | undefined][]) {
  const { share: usual } = thing;
  const known = shares.flatMap(([souvenir, share]) => (share === undefined ? [] : [{ souvenir, share }]));
  const sum = known.reduce((before, { share }) => before + odds(share) - odds(usual), odds(usual));
  if (known.length === 0) return { thing: thing as Thing & Changed, sum };
  const share = Math.round(100 / (1 + Math.exp(-sum)));
  const by =
    share - usual < least
      ? []
      : known
          .filter((one) => one.share > usual)
          .sort((a, b) => b.share - a.share)
          .map(({ souvenir }) => souvenir);
  return { thing: { ...thing, share, usual, by, mixed: known.length > 1 }, sum };
}

/** The build of a hero with the souvenirs one has: the likeliest six items with one pair of boots, and the augments. */
export function buildWith(hero: Hero, { level, souvenirs: own }: Pick<Run, 'level' | 'souvenirs'>): Build {
  const build = hero[level];
  const chosen = own.filter((key) => build.with[key]);
  if (chosen.length === 0) return { ...build, augments: build.augments.slice(0, mostAugments) };
  const likeliest = [...build.items, ...build.more]
    .map((one) =>
      changed(
        one,
        chosen.map((key) => [key, build.with[key]?.items?.[one.item]]),
      ),
    )
    .sort((a, b) => b.sum - a.sum)
    .map(({ thing }) => thing);
  const boots = likeliest.find((one) => item(one.item).boots);
  return {
    ...build,
    items: likeliest
      .filter((one) => one === boots || !item(one.item).boots)
      .slice(0, places)
      .sort((a, b) => a.stage - b.stage || b.share - a.share),
    augments: build.augments
      .map((one) =>
        changed(
          one,
          chosen.map((key) => [key, build.with[key]?.augments?.[augmentKey(one)]]),
        ),
      )
      .sort((a, b) => b.sum - a.sum)
      .slice(0, mostAugments)
      .map(({ thing }) => thing),
  };
}

/** "46% of winners with Training Scope, usually 6%", or null when no souvenir made it more frequent. */
export function whyMore({ share, usual, by = [], mixed }: Changed & { share: number }, t: Text, language: keyof Words) {
  if (by.length === 0 || usual === undefined) return null;
  const names = by.map((key) => say(souvenirOf(key).name, language)).join(', ');
  return t(mixed ? 'De_RaisedAbout' : 'De_RaisedWith', share, names, usual);
}

/**
 * What a souvenir does to the build, told where it is chosen: on a phone the items are far above. Null when it only
 * brings what is there anyway.
 */
export function effectOf(
  hero: Hero,
  run: Pick<Run, 'level' | 'souvenirs'>,
  souvenir: string,
  t: Text,
  language: keyof Words,
) {
  const names = (list: readonly { item: string }[]) => list.map((one) => say(item(one.item).name, language)).join(', ');
  const now = buildWith(hero, run).items;
  const raised = now.filter(({ by }) => by?.includes(souvenir));
  if (raised.length > 0) return t('De_Raises', names(raised));
  const without = buildWith(hero, { ...run, souvenirs: run.souvenirs.filter((key) => key !== souvenir) }).items;
  const shares = hero[run.level].with[souvenir]?.items;
  const lowered = without.filter((one) => (one.usual ?? one.share) - (shares?.[one.item] ?? 100) >= least);
  if (lowered.length > 0) return t('De_Lowers', names(lowered));
  return now.every((one) => without.some((other) => other.item === one.item)) ? t('De_NoChange') : null;
}

const partsOf = (key: string) => item(key).parts;

/** Takes something one has out of the needed parts, also when it is only a part of a part. */
function taken(needed: string[], have: string): boolean {
  // Kaya and Sange goes into Trident, which is made of the same two.
  const pieces = needed.includes(have) ? [have] : partsOf(have);
  if (pieces.length > 0 && pieces.every((piece) => needed.includes(piece))) {
    for (const piece of pieces) needed.splice(needed.indexOf(piece), 1);
    return true;
  }
  return needed.some((part, index) => {
    const deeper = [...partsOf(part)];
    if (!taken(deeper, have)) return false;
    needed.splice(index, 1, ...deeper);
    return true;
  });
}

/** What of the owned items goes into another one, and what they were worth. */
function madeFrom(key: string, owned: readonly string[]) {
  const needed = [...partsOf(key)];
  const from: string[] = [];
  let saved = 0;
  for (const have of owned) {
    if (have === key || !taken(needed, have)) continue;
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

export interface Wanted extends Omit<BuildItem, 'item'> {
  key: string;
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
  const wanted = build.items.flatMap(({ item: key, ...step }): Wanted[] => {
    if (bought.includes(key) || isInside(key, owned)) return [];
    const { cost, boots: isBoots } = item(key);
    const { from, pay } = madeFrom(key, owned);
    const instead = isBoots && boots && !from.includes(boots) ? boots : undefined;
    // The first boots are only a start, but nobody buys a second dear pair.
    if (instead && item(instead).cost * 2 >= cost) return [];
    return [{ key, ...step, cost, pay, from, instead }];
  });
  let free = places - owned.length;
  return [...wanted.filter(({ from }) => from.length > 0), ...wanted.filter(({ from }) => from.length === 0)].filter(
    ({ from, instead }) => from.length > 0 || instead || free-- > 0,
  );
}

/** Which item of the build a purchase goes into, at once or as a part of its part. */
export const goesInto = (key: string, build: Build) =>
  build.items.find((step) => taken([...partsOf(step.item)], key))?.item;

/** Cheap things for the first shops. Once the build has begun, only its own parts are worth it. */
export function firstBuys(build: Build, bought: readonly string[]) {
  const owned = carried(bought);
  const begun = build.items.some(({ item: key }) => bought.includes(key));
  const next = new Set(itemsNext(build, bought).map(({ key }) => key));
  return build.first.flatMap(({ item: key }) => {
    // A souvenir may have brought it to the build itself.
    if (build.items.some((step) => step.item === key)) return [];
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

/** The augments of the souvenirs one has. Those of another hero's souvenirs are of no use. */
const augmentsOfOwn = (hero: Hero, { souvenirs: own }: Pick<Run, 'souvenirs'>) =>
  souvenirs.filter((one) => own.includes(one.key) && isFor(one, hero.key)).flatMap(ownAugments);

type ForAugments = Pick<Run, 'augments' | 'bought' | 'level' | 'souvenirs'>;

/** What is marked as there. */
export const augmentsHad = (hero: Hero, run: ForAugments): Augment[] =>
  [...skillAugments(hero), ...augmentsOfOwn(hero, run)].filter((one) =>
    (run.augments[hero.key] ?? []).includes(augmentKey(one)),
  );

/**
 * The augments that are not there yet, for the skills and for the souvenirs one has, the most frequent first, each with
 * the item that holds it: a bought one if it can.
 */
export const augmentsNext = (hero: Hero, run: ForAugments) => {
  const owned = carried(run.bought[hero.key] ?? []);
  return [...buildWith(hero, run).augments, ...augmentsOfOwn(hero, run)]
    .filter((one) => !(run.augments[hero.key] ?? []).includes(augmentKey(one)))
    .sort((a, b) => b.share - a.share)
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
