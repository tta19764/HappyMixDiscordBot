// Collects the facts of the guide for a Dota 2 event and writes src/HappyMix.Web/src/features/dota-event/facts.json:
//   node tools/dota-event.mjs
// Names, prices, recipes, stages and bosses come from the game's own files, which SteamDatabase keeps on GitHub. What
// winning teams buy comes from github.com/madonchik123/dc-build-brain, whose owner allows it if the project is named.
// Names in Ukrainian and Russian come from a copy of the game's files that keeps every language, muk-as/DOTA2_CLIENT.
// Only facts are taken. The sentences are ours, in words.json next to the facts; docs/DOTA_EVENT.md tells how to
// replace both for the next event.
import { readFileSync, writeFileSync } from 'node:fs';

const game = 'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/master/game';
const addon = `${game}/dota_addons/dark_carnival`;
const scripts = `${game}/dota/pak01_dir/scripts`;
const texts = `${game}/dota/pak01_dir/resource/localization`;
const everyLanguage = 'https://raw.githubusercontent.com/muk-as/DOTA2_CLIENT/HEAD/game';
const languages = { uk: 'ukrainian', ru: 'russian' };
/** The souvenirs' pictures are only in the game itself; this project keeps them on GitHub. */
const souvenirPictures = 'highestop/dota2-midway-of-madness';
const runs = 'https://raw.githubusercontent.com/madonchik123/dc-build-brain/dc-brain-data/meta.json';
const pictures = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
const ourWords = (name) =>
  JSON.parse(
    readFileSync(new URL(`../src/HappyMix.Web/src/features/dota-event/${name}.json`, import.meta.url), 'utf8'),
  );
/** Our sentences, and those about souvenirs, which get their numbers and names here. */
const ours = { ...ourWords('words'), souvenirs: ourWords('souvenirWords') };
/** What winners had, and what they had more or less often with each souvenir; dota-event-souvenirs.py counted it. */
const counted = JSON.parse(readFileSync(new URL('dota-event-souvenirs.json', import.meta.url), 'utf8'));
const out = new URL('../src/HappyMix.Web/src/features/dota-event/facts.json', import.meta.url);

/** The levels of difficulty whose runs the two builds of a hero come from, as the feed counts them. */
const levels = { low: '3', high: '5' };
/** The stage after which the first purchases are looked at. */
const early = '4';

/** What helps in which trouble, the best known first; a hero only gets what the shop offers that hero. */
const swaps = {
  armor: ['watchers_gaze', 'assault', 'desolator'],
  hits: ['shivas_guard', 'assault', 'dc_vermillion_robe', 'satanic', 'dc_giants_ring'],
  magic: ['black_king_bar', 'dc_arcanists_armor', 'pipe'],
  cooldown: ['octarine_core', 'dc_spell_prism'],
  team: ['ristuls_devotion', 'guardian_greaves', 'dc_boots_of_bearing', 'dc_arcanists_armor', 'dc_trickster_cloak'],
  escape: ['wind_waker', 'dc_force_boots'],
};

const read = async (url) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  // Some of the game's texts are UTF-16.
  return (bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString('utf16le') : bytes.toString('utf8')).replace(
    /^\uFEFF/,
    '',
  );
};

/** "key" "value" and "key" { … }, as most of the game's files are. */
function pairs(text) {
  const tokens = text
    .replace(/^#base.*$/gm, '')
    .replace(/^([^"\n]*(?:"[^"\n]*"[^"\n]*)*?)\/\/.*$/gm, '$1')
    .matchAll(/"((?:[^"\\]|\\.)*)"|([{}])/g);
  const block = () => {
    const found = {};
    for (let token = tokens.next(); !token.done && token.value[2] !== '}'; token = tokens.next()) {
      const [, key] = token.value;
      const { value } = tokens.next();
      if (!value) break;
      const inner = value[2] === '{' ? block() : value[1];
      found[key] = typeof inner === 'object' && typeof found[key] === 'object' ? { ...found[key], ...inner } : inner;
    }
    return found;
  };
  return block();
}

/** key = value, as the newer files are. */
function values(text) {
  const tokens = text.replace(/<!--.*?-->/s, '').matchAll(/(?:\w+:)?"([^"]*)"|([{}[\]])|([\w.-]+)/g);
  const next = () => tokens.next().value;
  const value = (token) => {
    if (token[2] === '{') {
      const found = {};
      for (let key = next(); key[2] !== '}'; key = next()) found[key[3] ?? key[1]] = value(next());
      return found;
    }
    if (token[2] === '[') {
      const found = [];
      for (let item = next(); item[2] !== ']'; item = next()) found.push(value(item));
      return found;
    }
    return token[1] ?? (Number.isNaN(+token[3]) ? token[3] : +token[3]);
  };
  return value(next());
}

const strings = (text) =>
  new Map(
    [...text.matchAll(/^\s*"([^"]+)"\s+"((?:[^"\\]|\\.)*)"/gm)].map(([, key, value]) => [
      key.replace(/:\w+$/, '').toLowerCase(),
      value,
    ]),
  );

const [baseItems, ownItems, levelItems, relics, units, mode, pool, unlocks, fights, ...named] = await Promise.all([
  read(`${scripts}/npc/items.txt`).then(pairs),
  read(`${addon}/scripts/npc/npc_items_custom.txt`).then(pairs),
  read(`${addon}/scripts/npc/npc_items_levels_override.txt`).then(pairs),
  read(`${addon}/scripts/npc/npc_items_relics.txt`).then(pairs),
  read(`${addon}/scripts/npc/npc_units_custom.txt`).then(pairs),
  read(`${scripts}/dark_carnival_game_mode.vdata`).then(values),
  read(`${scripts}/dark_carnival_game_mode_item_pool.vdata`).then(values),
  read(`${scripts}/events/dark_carnival/blessings.vdata`).then(values),
  read(`${scripts}/dark_carnival_game_mode_encounters.vdata`).then(values),
  read(`${texts}/abilities_english.txt`).then(strings),
  read(`${texts}/dota_english.txt`).then(strings),
  read(`${texts}/dark_carnival_game_mode_english.txt`).then(strings),
  read(`${addon}/resource/addon_english.txt`).then(strings),
]);
const meta = JSON.parse(await read(runs));

// The game marks the gender of a name in front of it.
const plain = (name) => name?.replace(/^#\|\w\|#/, '');
const words = new Map(named.flatMap((one) => [...one]));
const word = (key) => {
  const found = plain(words.get(key.toLowerCase()));
  if (!found) throw new Error(`No name for ${key}`);
  return found;
};
const translated = Object.fromEntries(
  await Promise.all(
    Object.entries(languages).map(async ([code, language]) => {
      const texts = await Promise.all(
        [
          `dota/pak01_dir/resource/localization/abilities_${language}.txt`,
          `dota/pak01_dir/resource/localization/dota_${language}.txt`,
          `dota/pak01_dir/resource/localization/dark_carnival_game_mode_${language}.txt`,
          `dota_addons/dark_carnival/resource/addon_${language}.txt`,
        ].map((path) => read(`${everyLanguage}/${path}`).then(strings)),
      );
      return [code, new Map(texts.flatMap((one) => [...one]))];
    }),
  ),
);
/** A name in the three languages, or one string where the game calls it the same everywhere. */
const named3 = (key) => {
  const en = word(key);
  const [uk, ru] = Object.values(translated).map((texts) => plain(texts.get(key.toLowerCase())) ?? en);
  return uk === en && ru === en ? en : { en, uk, ru };
};

const files = [baseItems, ownItems, levelItems].map((file) => Object.values(file)[0]);
const raw = (key) => Object.assign({}, ...files.map((file) => file[key]));
const costOf = (key) => Number(raw(`item_${key}`).ItemCost ?? 0);
const partsOf = (key) => {
  const recipe = raw(`item_recipe_${key}`);
  // The event sells some items whole, so their recipes are switched off.
  const [first] = recipe.IsObsolete === '1' ? [] : Object.values(recipe.ItemRequirements ?? {});
  return first
    ? first
        .split(';')
        .filter(Boolean)
        .map((part) => part.replace(/^item_|\*$/g, ''))
    : [];
};

const has = async (path) => (await fetch(`${pictures}/${path}.png`, { method: 'HEAD' })).ok;
/** The event's own items borrow the picture of the old item they are named after, where the site has it. */
async function pictureOf(key) {
  const own = raw(`item_${key}`).AbilityTextureName?.split('/').at(-1);
  for (const name of [key, own, own?.replace(/^(dc|item)_/, ''), key.replace(/^dc_/, '')])
    if (name && (await has(`items/${name}`))) return name;
  return null;
}

const share = (value) => Math.round(value * 1000) / 10;
const strip = (key) => key.replace(/^item_/, '');
const used = new Set();
/** How a hero fights, told by what the winners buy. */
const kindOf = ({ items }) => {
  const has = (...keys) => items.some(({ item }) => keys.includes(item));
  if (has('berserkers_sabatons')) return 'front';
  return has('greater_crit', 'hydras_breath') ? 'attack' : 'spells';
};

/** The odds of a share in percent, as advice.ts reckons them too. */
const odds = (percent) => {
  const part = Math.min(0.998, Math.max(0.002, percent / 100));
  return Math.log(part / (1 - part));
};
/**
 * What souvenirs can bring to the first `size` things: those that get near the last of them with the two souvenirs that
 * help them most. The rest would only make the page heavier.
 */
function reachable(usual, souvenirs, last) {
  const line = odds(last) - 0.3;
  return Object.keys(usual).filter((key) => {
    const lifts = souvenirs
      .map((changed) => (changed[key] === undefined ? 0 : odds(changed[key]) - odds(usual[key])))
      .filter((lift) => lift > 0)
      .sort((a, b) => b - a);
    return odds(usual[key]) + (lifts[0] ?? 0) + (lifts[1] ?? 0) >= line;
  });
}

/** The six items most winners had, with one pair of boots, and those that souvenirs can bring instead. */
function itemsOf({ items, souvenirs }) {
  const known = Object.entries(items)
    .filter(([key]) => key !== 'boots' && !key.startsWith('dark_carnival_') && costOf(key) > 0)
    .sort(([, [a]], [, [b]]) => b - a);
  const boots = known.find(([key]) => isBoots(key))?.[0];
  const six = known.filter(([key]) => key === boots || !isBoots(key)).slice(0, 6);
  const usual = Object.fromEntries(known.map(([key, [percent]]) => [key, percent]));
  const near = new Set(
    reachable(
      usual,
      Object.values(souvenirs).map((one) => one.items ?? {}),
      six.at(-1)[1][0],
    ),
  );
  const tell = ([key, [percent, round]]) => {
    used.add(key);
    return { item: key, share: Math.round(percent), stage: round };
  };
  return {
    items: six.map(tell).sort((a, b) => a.stage - b.stage || b.share - a.share),
    more: known.filter((one) => near.has(one[0]) && !six.includes(one)).map(tell),
  };
}

/** With which souvenirs winners had other things, in percent; `named` gives our name of a thing, or none. */
const changedBy = (souvenirs, named) =>
  Object.fromEntries(
    Object.entries(souvenirs).flatMap(([souvenir, one]) => {
      const changed = Object.fromEntries(
        ['items', 'augments'].flatMap((which) => {
          const found = Object.entries(one[which] ?? {}).flatMap(([key, percent]) => {
            const name = named[which](key);
            return name ? [[name, Math.round(percent)]] : [];
          });
          return found.length > 0 ? [[which, Object.fromEntries(found)]] : [];
        }),
      );
      return Object.keys(changed).length > 0 ? [[souvenir, changed]] : [];
    }),
  );

function buildOf(hero, level, runsOf, offered) {
  const own = counted[level][hero];
  const { items, more } = itemsOf(own);
  const { augments, names } = augmentsOf(hero, own);
  const known = new Set([...items, ...more].map(({ item }) => item));
  const chosen = new Set(items.map(({ item }) => item));
  const first = runsOf.checkpoints[early].items
    .map(({ item, rate }) => ({ item: strip(item), share: Math.round(rate * 100) }))
    .filter(({ item }) => item !== 'boots' && !item.startsWith('#') && !chosen.has(item) && costOf(item) > 0)
    .slice(0, 4);
  for (const { item } of first) used.add(item);
  const other = Object.entries(swaps).flatMap(([trouble, list]) => {
    // Armor only troubles those who attack.
    if (trouble === 'armor' && !chosen.has('greater_crit')) return [];
    const found = list.filter((one) => offered.has(one) || chosen.has(one));
    for (const item of found) used.add(item);
    return found.length > 0 ? [{ trouble, items: found }] : [];
  });
  return {
    games: runsOf.games,
    winRate: share(runsOf.wr),
    items,
    more,
    first,
    swaps: other,
    augments,
    with: changedBy(own.souvenirs, {
      items: (key) => known.has(key) && key,
      augments: (key) => names.get(key),
    }),
    points: takenOf(runsOf.upgrades.rows),
  };
}

const locked = new Map(unlocks.m_vecHeroUnlocks.map((one) => [one.strHero, one]));
const heroName = (key) => word(`npc_dota_hero_${key}`);

/** The eight ways to spend points, in the order of the game. */
const nodes = Object.values(unlocks.m_mapBlessings);
const paths = nodes
  .filter(({ bStartNode }) => bStartNode === true || bStartNode === 'true')
  .map((first) => ({
    title: first.strLocPathTitle.replace('#', ''),
    place: +first.strLocPathTitle.at(-1),
    steps: nodes.filter(({ vecPos }) => vecPos[1] === first.vecPos[1]).sort((a, b) => a.vecPos[0] - b.vecPos[0]),
  }))
  .sort((a, b) => a.place - b.place)
  .map(({ title, steps }) => ({
    key: word(title).toLowerCase(),
    name: named3(title),
    steps: steps.map(({ BlessingType, nCost, flValue }) => ({ type: BlessingType, cost: nCost, value: flValue })),
  }));
/**
 * How many of a hero's players have each step, in percent. The feed misses a few steps: those take the next one, and
 * the last ones stay unknown.
 */
const takenOf = (rows) =>
  paths.map(({ key }) => {
    const shares = rows[key].map((one) => (one ? Math.round(one.rate * 100) : null));
    return shares.map((share, step) => share ?? shares.slice(step).find((next) => next !== null) ?? null);
  });

/** Dagon has five levels: "60 90 120 150 180". */
const numberOf = (value, level = 1) => {
  const all = String(typeof value === 'object' ? value.value : value).split(' ');
  return Number(all[Math.min(level, all.length) - 1]);
};
const valuesOf = (item, level) =>
  Object.fromEntries(Object.entries(item?.AbilityValues ?? {}).map(([key, value]) => [key, numberOf(value, level)]));
/** Only boots make a hero this much faster, and only one pair of them counts. */
const isBoots = (key) =>
  files.some((file) =>
    Object.entries(valuesOf(file[`item_${key}`])).some(
      ([name, value]) => /^(bonus_)?move(ment)?(_speed)?(_melee)?$/.test(name) && value >= 45,
    ),
  );

const relicValues = Object.fromEntries(
  Object.entries(Object.values(relics)[0]).map(([key, item]) => [
    key.replace('item_dark_carnival_relic_', ''),
    valuesOf(item),
  ]),
);
// Only a skill has a description; the other keys under its name are its numbers.
const abilityNames = [...words].filter(
  ([key]) => /^dota_tooltip_ability_(?!item_)\w+$/.test(key) && words.has(`${key}_description`),
);
// Two forms of one skill, (Ranged) and (Melee), are one for us.
const form = /\s*\([^)]*\)$/;
const short = (name) => plain(name).replace(form, '').toLowerCase();
/** The names of a hero's skills in our sentences, <Counter Helix>, as each language of the game writes them. */
function sentenceOf(key, owner) {
  const sentence = ours.souvenirs[key];
  if (!sentence) throw new Error(`souvenirWords.json says nothing about the souvenir ${key}`);
  return Object.fromEntries(
    Object.entries(sentence).map(([language, text]) => [
      language,
      text
        .replace(/<([^>]+)>/g, (_, name) => {
          const known = abilityNames.filter(([, one]) => short(one) === name.toLowerCase()).map(([one]) => one);
          const found = known.find((one) => one.startsWith(`dota_tooltip_ability_${owner}_`)) ?? known[0];
          if (!found) throw new Error(`No skill ${name} for ${key}`);
          return translated[language]?.get(found)?.replace(form, '') ?? name;
        })
        .replace(/\{(\w+)\}/g, (_, name) => {
          const value = relicValues[key]?.[name];
          if (value === undefined || Number.isNaN(value)) throw new Error(`${key} has no ${name}`);
          return language === 'en' ? String(value) : String(value).replace('.', ',');
        }),
    ]),
  );
}

const pictureHead = await fetch(`https://api.github.com/repos/${souvenirPictures}/commits/HEAD`).then((one) =>
  one.json(),
);
const pictureTree = await fetch(
  `https://api.github.com/repos/${souvenirPictures}/git/trees/${pictureHead.sha}?recursive=1`,
).then((one) => one.json());
const souvenirFile = (key) => {
  const found = pictureTree.tree.find(({ path }) => path.includes(`/item_dark_carnival_relic_${key}-`));
  if (!found) throw new Error(`No picture of ${key}`);
  return found.path.split('/').at(-1);
};

const abilities = {};
function abilityOf(key) {
  abilities[key] ??= { name: named3(`DOTA_Tooltip_ability_${key}`), picture: null };
  return key;
}
const augmentKinds = [
  [/cooldown|charge_restore/i, 'cooldown'],
  [/lifesteal|heal|regen/i, 'heal'],
  [/damage|dps|crit|impact|instances/i, 'damage'],
  [/radius|area|aoe|width|distance|range/i, 'area'],
  [/duration/i, 'time'],
  [/speed|slow/i, 'speed'],
];
/** What of a souvenir grows; the first that fits. */
const souvenirKinds = [
  [/cooldown/i, 'cooldown'],
  [/magic_resist_reduction|health_loss|per_kill|agility|attributes|^int$/, 'power'],
  [/chance|frequency|interval|num_attacks/, 'often'],
  [/speed|slow|rate|per_second|attack_time/, 'speed'],
  [/barrier|armor|block|defense|resist|health$|evasion|^reduction$|^egg$/, 'defense'],
  [/^damage|burst|impact|amp$|crit|burn$|bleed|splash|slash|falloff|explosion$/, 'damage'],
  [/duration|extension/, 'time'],
  [/lifesteal|heal(?!th)|regen/, 'heal'],
  [/radius|area|aoe|size|width|distance|range|reach|cleave/, 'area'],
  [/damage/, 'damage'],
  [
    /count|charges|stacks|strikes|targets|bounces|jumps|quills|fish|zombies|troopers|gunners|turrets|archers|warriors|hawks|bombs|fireballs|meteors|heroes|illusions|gold|rerolls/,
    'amount',
  ],
];
/**
 * The augments of a hero's skills that most winners have, and those that souvenirs can bring: the skill, what of it
 * grows, and the items that usually hold it. `names` tells which key of the count is which.
 */
function augmentsOf(key, { augments, souvenirs }) {
  const names = new Map();
  const known = {};
  for (const [augment, [percent, hosts]] of Object.entries(augments).sort(([, [a]], [, [b]]) => b - a)) {
    const skill = abilityNames
      .map(([one]) => one.replace('dota_tooltip_ability_', ''))
      .filter((one) => one.startsWith(`${key}_`) && augment.toLowerCase().startsWith(`${one}_`))
      .sort((a, b) => b.length - a.length)
      .at(0);
    if (!skill) continue;
    const what = augmentKinds.find(([pattern]) => pattern.test(augment.slice(skill.length)))?.[1] ?? 'power';
    const name = `${skill}.${what}`;
    if ([...names.values()].includes(name)) continue;
    names.set(augment, name);
    known[augment] = { skill, what, share: percent, into: hosts };
  }
  const list = Object.keys(known);
  const usual = Object.fromEntries(list.map((one) => [one, known[one].share]));
  const last = usual[list[Math.min(8, list.length) - 1]];
  const near = new Set(
    reachable(
      usual,
      Object.values(souvenirs).map((one) => one.augments ?? {}),
      last,
    ),
  );
  for (const one of list) if (!near.has(one)) names.delete(one);
  return {
    names,
    augments: [...names.keys()].map((one) => {
      const { skill, share, ...rest } = known[one];
      return { skill: abilityOf(skill), ...rest, share: Math.round(share) };
    }),
  };
}
/** The augments that improve a souvenir itself, and how many of its owners have them. */
function ownAugmentsOf(souvenir) {
  const found = [];
  for (const [augment, [percent, hosts]] of Object.entries(counted.own[souvenir] ?? {})) {
    const part = augment.replace(`relic_${souvenir}_`, '');
    const what = souvenirKinds.find(([pattern]) => pattern.test(part))?.[1] ?? 'power';
    if (!found.some((one) => one.what === what)) found.push({ what, share: Math.round(percent), into: hosts });
  }
  return found;
}
/** The souvenirs a hero may take first, the best known ones, with how often those runs were won. */
const firstSouvenirs = (runsOf) =>
  (runsOf.dialogs.DoorPrize ?? [])
    .filter(({ picked }) => picked >= 100)
    .sort((a, b) => b.wr - a.wr)
    .map(({ option, pick_rate, wr }) => ({ key: option, share: Math.round(pick_rate * 100), winRate: share(wr) }));

const heroes = [];
const offeredTo = {};
for (const one of Object.values(pool).filter((one) => one?.m_sHeroName)) {
  const key = one.m_sHeroName.replace('npc_dota_hero_', '');
  const found = meta.heroes[one.m_sHeroName];
  const offered = new Set([...one.m_Items.m_vecItemNames, ...one.m_Antiques.m_vecItemNames].map(strip));
  const { all } = found;
  const high = buildOf(key, 'high', found[levels.high], offered);
  for (const [pool, list] of [
    ['own', one.m_Souvenirs],
    ['extra', one.m_FlexSouvenirPool],
  ])
    for (const name of list?.m_vecItemNames ?? []) {
      const relic = name.replace('item_dark_carnival_relic_', '');
      offeredTo[relic] ??= { own: [], extra: [] };
      offeredTo[relic][pool].push(key);
    }
  heroes.push({
    key,
    name: heroName(key),
    kind: kindOf(high),
    cogs: locked.get(key)?.nCost ?? 0,
    story: Boolean(locked.get(key)?.bRequiresAct2Chapter2),
    games: all.games,
    winRate: share(all.wr),
    skills: found[levels.high].skill_builds[0].order.map(abilityOf),
    souvenirs: firstSouvenirs(found[levels.high]),
    low: buildOf(key, 'low', found[levels.low], offered),
    high,
  });
}
// The event changed many skills; their pictures are the old ones.
await Promise.all(
  Object.entries(abilities).map(async ([key, ability]) => {
    for (const name of new Set([key, key.replace(/_dc$/, '')]))
      if (!ability.picture && (await has(`abilities/${name}`))) ability.picture = name;
  }),
);
heroes.sort((a, b) => a.name.localeCompare(b.name, 'en'));

/** Two heroes in one team: how often those runs were won, and how many there were. */
const pairsOf = (level) => {
  const found = {};
  for (const { key } of heroes)
    for (const { hero, wr, n } of meta.heroes[`npc_dota_hero_${key}`][level].teammates) {
      const other = hero.replace('npc_dota_hero_', '');
      if (key < other) found[`${key} ${other}`] = [share(wr), n];
    }
  return found;
};

/** How much more often runs with a souvenir were won than all the runs of the same hero, over all its heroes. */
const souvenirs = Object.entries(offeredTo)
  .map(([key, { own, extra }]) => {
    let games = 0;
    let more = 0;
    const by = [];
    for (const hero of heroes) {
      const runsOf = meta.heroes[`npc_dota_hero_${hero.key}`][levels.high];
      const found = runsOf.souvenirs.find((one) => one.souvenir === key);
      if (!found) continue;
      games += found.n;
      more += found.n * (found.wr - runsOf.wr);
      if (found.n >= 200) by.push({ hero: hero.key, more: share(found.wr - runsOf.wr) });
    }
    const hero = own.length === 1 && extra.length === 0 ? own[0] : null;
    return {
      key,
      name: named3(`DOTA_Tooltip_ability_item_dark_carnival_relic_${key}`),
      text: sentenceOf(key, hero ?? own[0]),
      file: souvenirFile(key),
      hero,
      games,
      more: games >= 200 ? share(more / games) : null,
      augments: ownAugmentsOf(key),
      by: hero
        ? []
        : by
            .sort((a, b) => b.more - a.more)
            .slice(0, 4)
            .filter((one) => one.more > 0),
    };
  })
  .sort((a, b) =>
    word(`DOTA_Tooltip_ability_item_dark_carnival_relic_${a.key}`).localeCompare(
      word(`DOTA_Tooltip_ability_item_dark_carnival_relic_${b.key}`),
      'en',
    ),
  );

/** Those who wait between the stages. Only choices that everybody had at the same time are compared. */
const npc = 'npc_dota_dark_carnival_funhouse_event_npc';
const choices = {
  Bashy: ['glass_cannon', 'gold'],
  Tonko: ['cooldown_reduction', 'aoe_bonus', 'gold'],
  Tubby: ['grow', 'shrink', 'gold'],
  Zappy: ['spell_amp', 'magic_resistance', 'gold'],
  Doozy: ['item_extra_charge', 'universal_amplifier'],
  OgreMagi: ['random_gold', 'gain'],
};
const people = Object.keys(ours.people).map((key) => {
  const dialog = Object.keys(choices).find((one) => one.toLowerCase() === key.replace('_', ''));
  return {
    key,
    name: named3(`${npc}_${key}`),
    choices: (choices[dialog] ?? []).map((option) => {
      let offered = 0;
      let picked = 0;
      let won = 0;
      for (const hero of heroes) {
        const one = meta.heroes[`npc_dota_hero_${hero.key}`][levels.high].dialogs[dialog]?.find(
          (it) => it.option === option,
        );
        if (!one) continue;
        offered += one.offered;
        picked += one.picked;
        won += one.picked * one.wr;
      }
      return {
        name: named3(`${npc}_${key}_${option}`),
        share: Math.round((picked / offered) * 100),
        winRate: share(won / picked),
      };
    }),
  };
});

/** What an item adds by itself: our name of it, and how the game calls it. */
const gives = {
  damage: ['bonus_attack_damage', 'bonus_damage'],
  strength: ['bonus_strength', 'bonus_str', 'strength'],
  agility: ['bonus_agility'],
  intellect: ['bonus_intellect'],
  stats: ['bonus_all_stats'],
  health: ['bonus_health', 'bonus_hp'],
  mana: ['bonus_mana'],
  healthRegen: ['bonus_health_regen', 'health_regen', 'hp_regen', 'bonus_regen'],
  manaRegen: ['bonus_mana_regen', 'mana_regen'],
  armor: ['bonus_armor', 'armor'],
  attackSpeed: ['bonus_attack_speed', 'bonus_speed'],
  moveSpeed: ['bonus_movement_speed', 'bonus_movement_speed_melee', 'bonus_movement', 'bonus_move_speed'],
  moveShare: ['movement_speed_percent_bonus'],
  magicResist: ['bonus_magical_armor', 'magic_resistance', 'bonus_spell_resist'],
  evasion: ['bonus_evasion'],
  spellDamage: ['spell_amp'],
  lifesteal: ['lifesteal_percent', 'attack_lifesteal'],
  spellLifesteal: ['spell_lifesteal'],
  castRange: ['cast_range_bonus'],
  attackRange: ['base_attack_range', 'attack_range_bonus', 'bonus_attack_range'],
};
/** The last file only says that a number grows with the item's level, without the number itself. */
const numbersOf = (key) =>
  Object.fromEntries(
    files.flatMap((file) =>
      Object.entries(valuesOf(file[`item_${key}`], +(/_(\d)$/.exec(key)?.[1] ?? 1))).filter(
        ([, value]) => !Number.isNaN(value),
      ),
    ),
  );
/** Where the game's names mean something else than usual. */
const unlike = {
  // They add to the attribute one chooses; the words say so.
  dc_vambrace: () => ({}),
  dc_apex: () => ({}),
  // Only for a few seconds, after the button.
  hurricane_pike: ({ attackSpeed: _, ...rest }) => rest,
  swift_blink: ({ moveSpeed: _, ...rest }) => rest,
  manta: ({ moveSpeed, ...rest }) => ({ ...rest, moveShare: moveSpeed }),
  wind_lace: (_, { movement_speed }) => ({ moveSpeed: movement_speed }),
  dc_penta_edged_sword: (usual, { damage }) => ({ damage, ...usual }),
  specialists_array: (_, { damage, agility }) => ({ damage, agility }),
};
function givesOf(key) {
  const numbers = numbersOf(key);
  const usual = Object.fromEntries(
    Object.entries(gives).flatMap(([name, keys]) => {
      const value = keys.map((one) => numbers[one]).find((one) => one > 0);
      return value ? [[name, value]] : [];
    }),
  );
  return unlike[key]?.(usual, numbers) ?? usual;
}

const nameOf = (key) => word(`DOTA_Tooltip_ability_item_${key}`);
/** The next level of an item is made of the one before; for people it is one item with all its parts. */
const wholeParts = (key) =>
  partsOf(key).flatMap((part) =>
    part.startsWith('recipe_') ? [] : nameOf(part) === nameOf(key) ? wholeParts(part) : [part],
  );

/** Which heroes the shop offers it to, as the one who fits them. */
const offers = {};
for (const one of Object.values(pool).filter((one) => one?.m_sHeroName))
  for (const name of [...one.m_Items.m_vecItemNames, ...one.m_Antiques.m_vecItemNames]) {
    offers[strip(name)] ??= [];
    offers[strip(name)].push(one.m_sHeroName.replace('npc_dota_hero_', ''));
  }

// Everything that is shown needs its parts, those need theirs, and an item that is built out of another needs that one too.
for (const key of Object.keys(offers)) used.add(key);
for (const { items: had } of Object.values(counted.high))
  for (const key of Object.keys(had)) if (costOf(key) > 0 && !key.startsWith('dark_carnival_')) used.add(key);
for (const key of used) for (const part of wholeParts(key)) used.add(part);

/** Those the shop only has as a part have no price; it is that of the parts and the recipe. */
const priceOf = (key) =>
  costOf(key) || costOf(`recipe_${key}`) + wholeParts(key).reduce((sum, part) => sum + priceOf(part), 0);
/** The heroes whose winners had it most often, in percent. */
const ownersOf = (key) =>
  Object.entries(counted.high)
    .map(([hero, { items: had }]) => [hero, Math.round(had[key]?.[0] ?? 0)])
    .filter(([, percent]) => percent >= 3)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 6);

const items = Object.fromEntries(
  await Promise.all(
    [...used].sort().map(async (key) => [
      key,
      {
        name: named3(`DOTA_Tooltip_ability_item_${key}`),
        cost: priceOf(key),
        picture: await pictureOf(key),
        ...(raw(`item_${key}`).IsAntique === '1' && { event: true }),
        ...(isBoots(key) && { boots: true }),
        parts: wholeParts(key),
        gives: givesOf(key),
        ...(offers[key] && { to: offers[key].sort() }),
        by: ownersOf(key),
      },
    ]),
  ),
);

// Who holds an augment is only a hint, so it brings no new items to the page.
for (const { augments } of [...heroes.flatMap(({ low, high }) => [low, high]), ...souvenirs])
  for (const one of augments) one.into = one.into.filter((key) => items[key]);

const own = mode.dark_carnival_act2;
const troops = Object.values(units)[0];
const boss = (encounter) => {
  const unit = encounter.includes('cogliacci')
    ? 'npc_dota_boss_cogliacci'
    : `npc_dota_${encounter.replace(/^combat_\d+_/, '')}`;
  const { StatusHealth, ArmorPhysical, MagicalResistance } = troops[unit];
  return { name: named3(unit), health: +StatusHealth, armor: +ArmorPhysical, magic: +MagicalResistance };
};
/** The strongest three of those who come, the strongest first. */
const enemiesOf = (encounter) => {
  const found = new Set(
    [...JSON.stringify(fights[encounter]).matchAll(/"m_sEnemyName":"([^"]+)"/g)].map(([, unit]) => unit),
  );
  return [...found]
    .map((unit) => ({ name: named3(unit), health: +(troops[unit]?.StatusHealth ?? 0) }))
    .sort((a, b) => b.health - a.health)
    .slice(0, 3);
};
// The first room only starts the run. The last fight has no pool of gold of its own.
const stages = own.m_vecRounds.slice(1, own.m_vecRoundNameLocTokens.length + 1).map((round, index) => {
  const encounters = round.m_vecEncounterNames ?? [];
  const kind =
    index === 13 || index === 14
      ? 'final'
      : encounters[0]?.startsWith('bonus')
        ? 'show'
        : [3, 8].includes(index)
          ? 'boss'
          : 'fight';
  return {
    name: named3(own.m_vecRoundNameLocTokens[index]),
    kind,
    gold: round.m_nPerPlayerGoldPool ?? 0,
    shop: round.m_nShopMaxItemCost ?? 0,
    reroll: round.m_nRerollBaseCost ?? 0,
    arenas: encounters.map((one) => ({
      key: one,
      name: named3(one),
      ...((kind === 'boss' || kind === 'final') && { boss: boss(one) }),
      ...(kind === 'fight' && { seconds: fights[one].m_nDuration, enemies: enemiesOf(one) }),
    })),
  };
});

const difficulties = [0, 1, 2, 3, 4, 'infinite_nolevel'].map((level, index) => ({
  name: named3(`DOTA_DarkCarnivalGameMode_AscensionName_${level}`),
  runs: meta.difficulties[index + 1].matches,
  winRate: share(meta.difficulties[index + 1].wr),
}));

const facts = {
  read: meta.generated.slice(0, 10),
  runs: meta.matches,
  levels: { low: difficulties[levels.low - 1].name, high: difficulties[levels.high - 1].name },
  rules: {
    respawns: own.m_nPlayerStartingRespawns,
    life: [own.m_nLifePrice, own.m_nLifePriceIncreasePerAscension, own.m_nLifeMaxPrice],
    cogs: [
      own.m_nCarnivalTicketsForFirstForm,
      own.m_nCarnivalTicketsForSecondForm,
      own.m_nCarnivalTicketsForAscensionUnlock,
    ],
    cogsMore: [own.m_flCarnivalTicketsBonusPctPerAscensionLevel, unlocks.m_nPartyBonusPctPerMember],
  },
  difficulties,
  stages,
  paths,
  heroes,
  pairs: { low: pairsOf(levels.low), high: pairsOf(levels.high) },
  abilities,
  souvenirPictures: `https://cdn.jsdelivr.net/gh/${souvenirPictures}@${pictureHead.sha}/site/assets/icons/`,
  souvenirs,
  people,
  items,
};
writeFileSync(out, `${JSON.stringify(facts, null, 1)}\n`);
console.log(`${heroes.length} heroes, ${Object.keys(items).length} items, ${stages.length} stages, ${facts.runs} runs`);
