import type { BattlegroundsCard, BattlegroundsChange, BattlegroundsKind, BattlegroundsWords } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';

/** Every kind a season can have, in the order of the page. */
export const kinds: Record<BattlegroundsKind, TextKey> = {
  minion: 'Hs_Kind_minion',
  spell: 'Hs_Kind_spell',
  hero: 'Hs_Kind_hero',
  timewarped: 'Hs_Kind_timewarped',
  trinket: 'Hs_Kind_trinket',
};
export const kindOrder = Object.keys(kinds) as BattlegroundsKind[];

export const types = {
  aberration: 'Hs_Type_aberration',
  beast: 'Hs_Type_beast',
  demon: 'Hs_Type_demon',
  dragon: 'Hs_Type_dragon',
  elemental: 'Hs_Type_elemental',
  mech: 'Hs_Type_mech',
  murloc: 'Hs_Type_murloc',
  naga: 'Hs_Type_naga',
  pirate: 'Hs_Type_pirate',
  quilboar: 'Hs_Type_quilboar',
  undead: 'Hs_Type_undead',
  all: 'Hs_Type_all',
} satisfies Record<string, TextKey>;

export const keywords = {
  battlecry: 'Hs_Word_battlecry',
  deathrattle: 'Hs_Word_deathrattle',
  rally: 'Hs_Word_rally',
  endOfTurn: 'Hs_Word_endOfTurn',
  startOfCombat: 'Hs_Word_startOfCombat',
  avenge: 'Hs_Word_avenge',
  mission: 'Hs_Word_mission',
  activate: 'Hs_Word_activate',
  discover: 'Hs_Word_discover',
  chooseOne: 'Hs_Word_chooseOne',
  spellcraft: 'Hs_Word_spellcraft',
  magnetic: 'Hs_Word_magnetic',
  bloodGem: 'Hs_Word_bloodGem',
  refresh: 'Hs_Word_refresh',
  pass: 'Hs_Word_pass',
  divineShield: 'Hs_Word_divineShield',
  taunt: 'Hs_Word_taunt',
  reborn: 'Hs_Word_reborn',
  windfury: 'Hs_Word_windfury',
  venomous: 'Hs_Word_venomous',
  resilient: 'Hs_Word_resilient',
  stealth: 'Hs_Word_stealth',
} satisfies Record<string, TextKey>;

type Say = (key: TextKey) => string;

/** A type or keyword in the reader's language; one the site doesn't know yet as the game calls it. */
const named = (names: Record<string, TextKey>) => (id: string, t: Say) => {
  const key = names[id];
  return key ? t(key) : id.charAt(0).toUpperCase() + id.slice(1);
};
export const typeName = named(types);
export const keywordName = named(keywords);
export const keywordHint = (id: string) => `${keywords[id as keyof typeof keywords]}_Hint` as TextKey;

/** The language a reader gets a card in. Ukrainian is our own, and a text that isn't translated yet stays English. */
export const langOf = (card: BattlegroundsCard, language: string) =>
  language === 'ru' ? 'ru' : language === 'uk' && card.uk ? 'uk' : 'en';
export const wordsOf = (card: BattlegroundsCard, language: string) => card[langOf(card, language)] ?? card.en;
export const untranslated = (card: BattlegroundsCard, language: string) => language === 'uk' && !card.uk;
/** The other name of the card, for finding it in a game in another language. */
export const otherName = (card: BattlegroundsCard, language: string) => (language === 'en' ? card.ru : card.en).name;
/** What the card really says, when a reader sees our translation. */
export const originalOf = (card: BattlegroundsCard, language: string) =>
  langOf(card, language) === 'uk' ? card.en : undefined;

/** Our server keeps copies: the source asks sites not to show its pictures straight from it. */
const pictureOf = (server: string, card: BattlegroundsCard, look: 'art' | 'en' | 'ru', large?: boolean) =>
  `/api/v1/servers/${server}/games/battlegrounds/pictures/${card.id}/${look}${large ? '?large=true' : ''}`;
/** The square painting of a card. */
export const artOf = (server: string, card: BattlegroundsCard, large?: boolean) =>
  pictureOf(server, card, 'art', large);
/** The card as it looks in the game. Heroes don't have one, so theirs is the painting. */
export const renderOf = (server: string, card: BattlegroundsCard, language: string, large?: boolean) =>
  card.kind === 'hero' ? undefined : pictureOf(server, card, language === 'ru' ? 'ru' : 'en', large);

/** A card's picture has empty edges; this much of it (of 256 by 388) is the card. */
export const cardFrame = { left: 8, top: 16, width: 233, height: 333, of: [256, 388] } as const;

export const tiers = [1, 2, 3, 4, 5, 6, 7];
export const sorts = { tier: 'Hs_Sort_tier', name: 'Hs_Sort_name', attack: 'Hs_Attack', health: 'Hs_Health' } as const;
export type CardSort = keyof typeof sorts;
/** Shown before "Show more". */
export const atOnce = 48;

/** What is looked for, as the address has it. Lists are separated by commas; what is missing doesn't matter. */
export interface CardChoice {
  q?: string;
  /** Minions when it is missing. */
  kind?: BattlegroundsKind | 'all';
  /** One of them is a number, so the address has no quotes around it. */
  tier?: string | number;
  type?: string;
  /** The types are those of the lobby: cards that belong to no type are offered as well. */
  lobby?: true;
  word?: string;
  /** "3-6", "3-" or "-6". */
  atk?: string;
  hp?: string;
  /** Only what Duos adds, or everything but it. */
  duos?: 'only' | 'no';
  sort?: CardSort;
  view?: 'list';
  /** The open card. */
  card?: string;
  /** The open patch, and which of its cards. */
  build?: number;
  change?: ChangeKind;
}

const list = (value: string | number | undefined) =>
  value === undefined ? [] : String(value).split(',').filter(Boolean);
export const picked = (choice: CardChoice, key: 'tier' | 'type' | 'word') => list(choice[key]);

/** The choice with one value of a list added or taken away. */
export function toggle(choice: CardChoice, key: 'tier' | 'type' | 'word', value: string): CardChoice {
  const now = picked(choice, key);
  const next = now.includes(value) ? now.filter((item) => item !== value) : [...now, value];
  return {
    ...choice,
    [key]: next.join(',') || undefined,
    ...(key === 'type' && next.length === 0 && { lobby: undefined }),
  };
}

const oneOf = <Value extends string>(values: readonly Value[], value: unknown) =>
  values.find((known) => known === value);
/** The router reads "3" as a number, so everything is made text again. */
const text = (value: unknown, allowed: RegExp) => {
  const all = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return allowed.test(all) ? all : undefined;
};

export function rangeOf(value: string | undefined) {
  const [from = '', to = ''] = value?.split('-') ?? [];
  return { from: from ? Number(from) : undefined, to: to ? Number(to) : undefined };
}
export const rangeText = (from: number | undefined, to: number | undefined) =>
  from === undefined && to === undefined ? undefined : `${from ?? ''}-${to ?? ''}`;

const range = /^(?=.*\d)\d{0,3}-\d{0,3}$/;

/** Only choices that exist, without the usual ones. */
export function readCards(search: Record<string, unknown>): CardChoice {
  const kind = oneOf([...kindOrder, 'all' as const], search.kind);
  const sort = oneOf(Object.keys(sorts) as CardSort[], search.sort);
  const type = text(search.type, /^[a-z]+(,[a-z]+)*$/);
  const build = Number(search.build);
  const tier = text(search.tier, /^[1-7](,[1-7])*$/);
  const q = typeof search.q === 'string' || typeof search.q === 'number' ? String(search.q).slice(0, 100) : '';
  return {
    q: q || undefined,
    kind: kind === 'minion' ? undefined : kind,
    tier: tier?.length === 1 ? Number(tier) : tier,
    type,
    lobby: (type && (search.lobby === true || search.lobby === 'true')) || undefined,
    word: text(search.word, /^[a-zA-Z]+(,[a-zA-Z]+)*$/),
    atk: text(search.atk, range),
    hp: text(search.hp, range),
    duos: oneOf(['only', 'no'] as const, search.duos),
    sort: sort === 'tier' ? undefined : sort,
    view: search.view === 'list' ? 'list' : undefined,
    card: text(search.card, /^\w{1,60}$/),
    build: Number.isSafeInteger(build) && build > 0 ? build : undefined,
    change: oneOf(changeKinds, search.change),
  };
}

/** How many filters are on besides the kind and the search. */
export const filterCount = (choice: CardChoice) =>
  (['tier', 'type', 'word'] as const).reduce((sum, key) => sum + picked(choice, key).length, 0) +
  (['atk', 'hp', 'duos'] as const).filter((key) => choice[key]).length;

/** Everything back to how it was, but for how the cards are shown. */
export const cleared = ({ kind, sort, view }: CardChoice): CardChoice => ({ kind, sort, view });

type Texts = (key: TextKey, ...values: (string | number)[]) => string;

function rangeLabel(value: string) {
  const { from, to } = rangeOf(value);
  if (from === undefined) return `≤ ${to}`;
  if (to === undefined) return `≥ ${from}`;
  return from === to ? `${from}` : `${from}–${to}`;
}

/** Every filter that is on, each with the choice without it. */
export function activeFilters(choice: CardChoice, t: Texts) {
  const names = {
    tier: (tier: string) => t('Hs_TierN', tier),
    type: (type: string) => typeName(type, t),
    word: (word: string) => keywordName(word, t),
  };
  const active: { key: string; label: string; next: CardChoice }[] = [];
  for (const key of ['tier', 'type', 'word'] as const)
    for (const value of picked(choice, key))
      active.push({ key: `${key}-${value}`, label: names[key](value), next: toggle(choice, key, value) });
  if (choice.lobby) active.push({ key: 'lobby', label: t('Hs_Lobby'), next: { ...choice, lobby: undefined } });
  for (const [key, name] of [
    ['atk', 'Hs_Attack'],
    ['hp', 'Hs_Health'],
  ] as const) {
    const value = choice[key];
    if (value) active.push({ key, label: `${t(name)} ${rangeLabel(value)}`, next: { ...choice, [key]: undefined } });
  }
  if (choice.duos)
    active.push({
      key: 'duos',
      label: t(choice.duos === 'only' ? 'Hs_DuosOnly' : 'Hs_Duos_no'),
      next: { ...choice, duos: undefined },
    });
  return active;
}

/** What is known of a card besides its text. */
export function factsOf(card: BattlegroundsCard, t: Texts): [string, string | number][] {
  const facts: [string, string | number | null][] = [
    [t('Hs_Tier'), card.tier],
    [t('Hs_Attack'), card.attack],
    [t('Hs_Health'), card.health],
    [t('Hs_Armor'), card.armor],
    [t(card.kind === 'timewarped' ? 'Hs_Chronum' : 'Hs_Cost'), card.cost],
    [t('Hs_Types'), card.types.map((type) => typeName(type, t)).join(', ') || null],
  ];
  return facts.filter((fact): fact is [string, string | number] => fact[1] !== null);
}

const singles: Record<BattlegroundsKind, TextKey> = {
  minion: 'Hs_One_minion',
  spell: 'Hs_One_spell',
  hero: 'Hs_One_hero',
  timewarped: 'Hs_One_timewarped',
  trinket: 'Hs_One_trinket',
};
/** What one card is, in a word or two. */
export function kindName(card: BattlegroundsCard, t: Texts) {
  if (card.kind === 'timewarped' && card.greater !== null) return t(card.greater ? 'Hs_Major' : 'Hs_Minor');
  if (card.kind === 'trinket' && card.greater !== null) return t(card.greater ? 'Hs_Greater' : 'Hs_Lesser');
  return t(singles[card.kind]);
}

/** Letters only: case, accents, "ё" and the marks around words don't matter. */
const fold = (value: string) =>
  value
    .replace(/<[^>]+>/g, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’"«»:]/g, '')
    .replace(/ґ/g, 'г');

const folded = new WeakMap<BattlegroundsCard, { names: string; all: string }>();
function textsOf(card: BattlegroundsCard) {
  let texts = folded.get(card);
  if (!texts) {
    const said = [card.en, card.ru, ...(card.uk ? [card.uk] : [])];
    const names = fold(said.map(({ name }) => name).join(' '));
    const rest = said.flatMap(({ text, power }) => [text, power]).join(' ');
    texts = { names, all: `${names} ${fold(rest)}` };
    folded.set(card, texts);
  }
  return texts;
}

const inRange = (value: number | null, wanted: string | undefined) => {
  if (!wanted) return true;
  const { from, to } = rangeOf(wanted);
  return value !== null && (from === undefined || value >= from) && (to === undefined || value <= to);
};

/** Whether a card can come up in a lobby with these types: everything without a type always can. */
const offered = (card: BattlegroundsCard, lobby: string[]) =>
  card.types.length === 0 || card.types.some((type) => type === 'all' || lobby.includes(type));

/** Whether a card fits all of the choice but its kind. `t` gives the names of types and keywords, to search in them too. */
export function fits(card: BattlegroundsCard, choice: CardChoice, t: Say) {
  const tier = picked(choice, 'tier');
  const type = picked(choice, 'type');
  const has = [...card.keywords, ...card.mentions];
  if (tier.length > 0 && !tier.includes(String(card.tier))) return false;
  if (type.length > 0)
    if (choice.lobby ? !offered(card, type) : !card.types.some((item) => item === 'all' || type.includes(item)))
      return false;
  if (!picked(choice, 'word').every((word) => has.includes(word))) return false;
  // The health of a hero is another thing than that of a minion.
  if ((choice.atk || choice.hp) && card.attack === null) return false;
  if (!inRange(card.attack, choice.atk) || !inRange(card.health, choice.hp)) return false;
  if (choice.duos && card.duos !== (choice.duos === 'only')) return false;
  if (!choice.q?.trim()) return true;
  const said = `${textsOf(card).all} ${fold([...card.types.map((id) => typeName(id, t)), ...has.map((id) => keywordName(id, t))].join(' '))}`;
  return fold(choice.q)
    .split(/\s+/)
    .every((word) => said.includes(word));
}

/** The cards of the choice in order, and how many every kind would have. */
export function find(cards: BattlegroundsCard[], choice: CardChoice, language: string, t: Say) {
  const fitting = cards.filter((card) => fits(card, choice, t));
  const counts: Partial<Record<BattlegroundsKind, number>> = {};
  for (const { kind } of fitting) counts[kind] = (counts[kind] ?? 0) + 1;
  const kind = choice.kind ?? 'minion';
  const words = fold(choice.q ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const inName = (card: BattlegroundsCard) =>
    words.length > 0 && words.every((word) => textsOf(card).names.includes(word)) ? 0 : 1;
  const sort = choice.sort ?? 'tier';
  const order = (one: BattlegroundsCard, other: BattlegroundsCard) =>
    inName(one) - inName(other) ||
    (sort === 'attack' || sort === 'health' ? (other[sort] ?? -1) - (one[sort] ?? -1) : 0) ||
    (sort === 'tier' ? (one.tier ?? 0) - (other.tier ?? 0) : 0) ||
    (sort === 'name' ? 0 : kindOrder.indexOf(one.kind) - kindOrder.indexOf(other.kind)) ||
    wordsOf(one, language).name.localeCompare(wordsOf(other, language).name, language);
  return {
    found: fitting.filter((card) => kind === 'all' || card.kind === kind).toSorted(order),
    counts,
    total: fitting.length,
  };
}

const known = (order: string[], ids: Iterable<string>) => {
  const all = new Set(ids);
  return [...order.filter((id) => all.has(id)), ...[...all].filter((id) => !order.includes(id)).toSorted()];
};

/** What there is to choose from in these cards. */
export const kindsIn = (cards: BattlegroundsCard[]) =>
  kindOrder.filter((kind) => cards.some((card) => card.kind === kind));
export const typesIn = (cards: BattlegroundsCard[]) =>
  known(
    Object.keys(types),
    cards.flatMap((card) => card.types),
  ).filter((type) => type !== 'all');
export const keywordsIn = (cards: BattlegroundsCard[]) =>
  known(
    Object.keys(keywords),
    cards.flatMap((card) => [...card.keywords, ...card.mentions]),
  );

/** A card that stands for its type: of that type only, better a minion, from the highest tier. */
export const faceOf = (type: string, cards: BattlegroundsCard[]) =>
  cards
    .filter((card) => card.types.length === 1 && card.types[0] === type)
    .toSorted(
      (one, other) =>
        kindOrder.indexOf(one.kind) - kindOrder.indexOf(other.kind) ||
        (other.tier ?? 0) - (one.tier ?? 0) ||
        (one.id < other.id ? -1 : 1),
    )[0];

const spoken: Record<string, RegExp> = {
  aberration: /\baberrations?\b/i,
  beast: /\bbeasts?\b/i,
  demon: /\bdemons?\b/i,
  dragon: /\bdragons?\b/i,
  elemental: /\belementals?\b/i,
  mech: /\bmechs?\b/i,
  murloc: /\bmurlocs?\b/i,
  naga: /\bnagas?\b/i,
  pirate: /\bpirates?\b/i,
  quilboar: /\bquilboars?\b/i,
  undead: /\bundead\b/i,
};
const wanted = new WeakMap<BattlegroundsCard, string[]>();
/** The types and keywords a card's text is about. */
function wantsOf(card: BattlegroundsCard) {
  let wants = wanted.get(card);
  if (!wants) {
    const said = card.en.text.replace(/<[^>]+>/g, '');
    wants = [...Object.keys(spoken).filter((type) => spoken[type]?.test(said)), ...card.mentions];
    wanted.set(card, wants);
  }
  return wants;
}

/**
 * Cards that go well with this one: the best are those whose text asks for what it is, then those that are what its
 * text asks for. Judged only by what is written on the cards, not by results of games.
 */
export function goesWith(card: BattlegroundsCard, cards: BattlegroundsCard[], most = 8) {
  const shared = (one: string[], other: string[]) => one.filter((id) => other.includes(id)).length;
  const is = (one: BattlegroundsCard) => [...one.types, ...one.keywords];
  return cards
    .filter((other) => other.id !== card.id && other.en.name !== card.en.name)
    .map((other) => {
      const asked = shared(is(card), wantsOf(other));
      const asks = shared(wantsOf(card), is(other));
      const same = shared(card.mentions, other.mentions);
      return { other, score: asked * 4 + asks * 3 + same * 2 + (asked > 0 && asks > 0 ? 3 : 0) };
    })
    .filter(({ score }) => score >= 3)
    .toSorted(
      (one, two) =>
        two.score - one.score ||
        Math.abs((one.other.tier ?? 9) - (card.tier ?? 4)) - Math.abs((two.other.tier ?? 9) - (card.tier ?? 4)) ||
        (one.other.id < two.other.id ? -1 : 1),
    )
    .slice(0, most)
    .map(({ other }) => other);
}

/** A piece of a card's text. */
export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  /** Not in the other version of the text. */
  changed: boolean;
}

/** The words of a text one by one, each with its look; <b> and <i> are the only tags. */
function wordsIn(value: string) {
  const words: Run[] = [];
  let bold = false;
  let italic = false;
  for (const part of value.split(/(<\/?[bi]>)/)) {
    if (part === '<b>' || part === '</b>') bold = part === '<b>';
    else if (part === '<i>' || part === '</i>') italic = part === '<i>';
    else for (const text of part.match(/\s+|[^\s]+/g) ?? []) words.push({ text, bold, italic, changed: false });
  }
  return words;
}

function joined(words: Run[]) {
  const runs: Run[] = [];
  for (const word of words) {
    const last = runs.at(-1);
    if (last && last.bold === word.bold && last.italic === word.italic && last.changed === word.changed)
      last.text += word.text;
    else runs.push({ ...word });
  }
  return runs;
}

export const runsOf = (value: string) => joined(wordsIn(value));

/** Both versions of a text with the words marked that the other one doesn't have. */
export function compareTexts(before: string, after: string): [Run[], Run[]] {
  const one = wordsIn(before);
  const two = wordsIn(after);
  // The longest row of words both have, in order.
  const same = Array.from({ length: one.length + 1 }, () => new Array<number>(two.length + 1).fill(0));
  const at = (row: number, column: number) => same[row]?.[column] ?? 0;
  for (let row = one.length - 1; row >= 0; row--)
    for (let column = two.length - 1; column >= 0; column--)
      (same[row] as number[])[column] =
        one[row]?.text === two[column]?.text
          ? at(row + 1, column + 1) + 1
          : Math.max(at(row + 1, column), at(row, column + 1));
  let row = 0;
  let column = 0;
  while (row < one.length || column < two.length) {
    const left = one[row];
    const right = two[column];
    if (left && right && left.text === right.text) {
      row++;
      column++;
    } else if (left && (!right || at(row + 1, column) >= at(row, column + 1))) {
      left.changed = left.text.trim() !== '';
      row++;
    } else if (right) {
      right.changed = right.text.trim() !== '';
      column++;
    }
  }
  return [joined(bridged(one)), joined(bridged(two))];
}

/** A space between two changed words is marked with them. */
const bridged = (words: Run[]) =>
  words.map((word, index) =>
    !word.text.trim() && words[index - 1]?.changed && words[index + 1]?.changed ? { ...word, changed: true } : word,
  );

export const changeKinds = ['changed', 'added', 'removed'] as const;
export type ChangeKind = (typeof changeKinds)[number];
export const changeNames: Record<ChangeKind, TextKey> = {
  changed: 'Hs_Changed',
  added: 'Hs_Added',
  removed: 'Hs_Removed',
};

export const changeKind = ({ before, after }: BattlegroundsChange): ChangeKind =>
  before ? (after ? 'changed' : 'removed') : 'added';

/** The changes of a patch that fit the search and the types, by what happened to the card. */
export function sortChanges(changes: BattlegroundsChange[], choice: CardChoice, t: Say) {
  const sorted: Record<ChangeKind, BattlegroundsChange[]> = { changed: [], added: [], removed: [] };
  for (const change of changes) {
    const card = change.after ?? change.before;
    if (card && fits(card, { q: choice.q, type: choice.type }, t)) sorted[changeKind(change)].push(change);
  }
  const first = changeKinds.find((kind) => sorted[kind].length > 0) ?? 'changed';
  return { sorted, open: choice.change ?? first };
}

export interface Difference {
  label: TextKey;
  before: number | null;
  after: number | null;
}

/** The numbers of a card that a patch changed. */
export function numbersChanged(before: BattlegroundsCard, after: BattlegroundsCard): Difference[] {
  const rows: [TextKey, 'tier' | 'cost' | 'attack' | 'health' | 'armor'][] = [
    ['Hs_Tier', 'tier'],
    [after.kind === 'timewarped' ? 'Hs_Chronum' : 'Hs_Cost', 'cost'],
    ['Hs_Attack', 'attack'],
    ['Hs_Health', 'health'],
    ['Hs_Armor', 'armor'],
  ];
  return rows
    .filter(([, key]) => before[key] !== after[key])
    .map(([label, key]) => ({ label, before: before[key], after: after[key] }));
}

/** Everything a patch changed about a card, in the reader's words. */
export function differences(before: BattlegroundsCard, after: BattlegroundsCard, language: string, t: Texts) {
  const same = (one: BattlegroundsWords, two: BattlegroundsWords) =>
    one.name === two.name && one.text === two.text && one.power === two.power;
  const said = (card: BattlegroundsCard, lang: 'en' | 'ru' | 'uk') => card[lang] ?? card.en;
  // Both sides are in one language.
  const own = langOf(before, language) === langOf(after, language) ? langOf(after, language) : 'en';
  // Sometimes only the English card was rewritten.
  const lang = same(said(before, own), said(after, own)) && !same(before.en, after.en) ? 'en' : own;
  const [was, now] = [said(before, lang), said(after, lang)];
  const typesOf = (card: BattlegroundsCard) => card.types.map((type) => typeName(type, t)).join(', ');
  const duosOf = (card: BattlegroundsCard) => t(card.duos ? 'Hs_DuosOnly' : 'Hs_Duos_any');
  const rows: [string, string, string][] = [
    ...numbersChanged(before, after).map(({ label, before, after }): [string, string, string] => [
      t(label),
      `${before ?? '–'}`,
      `${after ?? '–'}`,
    ]),
    [t('Hs_Name'), was.name, now.name],
    [t('Hs_Power'), was.power ?? '–', now.power ?? '–'],
    [t('Hs_Types'), typesOf(before) || '–', typesOf(after) || '–'],
    [t('Hs_Duos'), duosOf(before), duosOf(after)],
  ];
  return {
    rows: rows.filter(([, one, two]) => one !== two).map(([label, one, two]) => ({ label, before: one, after: two })),
    texts: was.text === now.text ? undefined : compareTexts(was.text, now.text),
    text: now.text,
    lang,
    untranslated: language === 'uk' && lang === 'en',
  };
}
