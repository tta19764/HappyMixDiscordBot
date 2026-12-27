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
const out = new URL('../src/HappyMix.Web/src/features/dota-event/facts.json', import.meta.url);

/** The levels of difficulty whose runs the two builds of a hero come from, as the feed counts them. */
const levels = { low: '3', high: '5' };
/** The stage after which the first purchases are looked at. */
const early = '4';

/** What helps in which trouble, the best known first; a hero is only told what the shop offers that hero. */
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

function buildOf(runsOf, offered) {
  const items = runsOf.build_path.map(({ item, share: part, round }) => {
    used.add(strip(item));
    return { item: strip(item), share: Math.round(part * 100), stage: Math.round(round) };
  });
  const chosen = new Set(items.map(({ item }) => item));
  const first = runsOf.checkpoints[early].items
    .map(({ item, rate }) => ({ item: strip(item), share: Math.round(rate * 100) }))
    .filter(({ item }) => item !== 'boots' && !item.startsWith('#') && !chosen.has(item) && costOf(item) > 0)
    .slice(0, 4);
  for (const { item } of first) used.add(item);
  const told = new Set();
  const other = Object.entries(swaps).flatMap(([trouble, list]) => {
    const item = list.find((one) => offered.has(one) && !chosen.has(one) && !told.has(one));
    if (!item) return [];
    // Armor only troubles those who attack.
    if (trouble === 'armor' && !chosen.has('greater_crit')) return [];
    told.add(item);
    used.add(item);
    return [{ trouble, item }];
  });
  return {
    games: runsOf.games,
    winRate: share(runsOf.wr),
    items,
    first,
    swaps: other,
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
const upgradeNames = Object.fromEntries(
  [...new Set(paths.flatMap(({ steps }) => steps.map(({ type }) => type)))].map((type) => [
    type,
    named3(`DOTA_LabyrinthBlessing_${type}_Name`),
  ]),
);
/** How many of a hero's players have each step, in percent. The feed misses a few steps, so those take the next one. */
const takenOf = (rows) =>
  paths.map(({ key }) => {
    const shares = rows[key].map((one) => (one ? Math.round(one.rate * 100) : null));
    return shares.map((share, step) => share ?? shares.slice(step).find((next) => next !== null) ?? 0);
  });

/** What the calculator adds up: the game's name of a value, and ours. */
const gives = [
  [/^(bonus_)?(strength|str)$/, 'str'],
  [/^(bonus_)?(agility|agi)$/, 'agi'],
  [/^(bonus_)?(intellect|int)$/, 'int'],
  [/^bonus_all_stats$/, 'all'],
  [/^bonus_(selected_)?stat$/, 'chosen'],
  [/^bonus_health$/, 'health'],
  [/^bonus_mana$/, 'mana'],
  [/^bonus_(attack_)?damage$/, 'damage'],
  [/^(bonus_)?armor$/, 'armor'],
  [/^bonus_attack_speed$/, 'haste'],
  [/^bonus_attack_speed_pct$/, 'hastePct'],
  [/^(bonus_)?move(ment)?(_speed)?(_melee)?$/, 'speed'],
  [/^(movement_speed_percent_bonus|bonus_movement_speed_pct)$/, 'speedPct'],
  [/^(bonus_magical_armor|(bonus_)?magic_resist(ance)?)$/, 'magic'],
  [/^spell_amp$/, 'spell'],
  [/^bonus_cooldown$/, 'cooldown'],
  [/^lifesteal_percent$/, 'lifesteal'],
  [/^spell_lifesteal$/, 'spellLifesteal'],
  [/^(cast_range_bonus|bonus_cast_range)$/, 'castRange'],
  [/^attack_range_bonus$/, 'range'],
  [/^(bonus_)?evasion$/, 'evasion'],
];
/** This one only hits with every shot; it is no damage of the hero. */
const notGiven = { dc_ballista: ['bonus_damage'] };
const numberOf = (value) => Number(String(typeof value === 'object' ? value.value : value).split(' ')[0]);
const valuesOf = (item) =>
  Object.fromEntries(Object.entries(item?.AbilityValues ?? {}).map(([key, value]) => [key, numberOf(value)]));
function givenBy(key) {
  const found = {};
  for (const file of files)
    for (const [name, value] of Object.entries(valuesOf(file[`item_${key}`]))) {
      const kind = gives.find(([pattern]) => pattern.test(name))?.[1];
      if (kind && value && !notGiven[key]?.includes(name)) found[kind] = value;
    }
  return found;
}

const attributes = { STRENGTH: 'str', AGILITY: 'agi', INTELLECT: 'int', ALL: 'all' };
/** What a hero has at level 1, and what each level adds. */
async function statsOf(key) {
  const file = Object.values(await read(`${scripts}/npc/heroes/npc_dota_hero_${key}.txt`).then(pairs))[0];
  const own = { ...baseHero, ...file[`npc_dota_hero_${key}`] };
  return {
    main: attributes[own.AttributePrimary.replace('DOTA_ATTRIBUTE_', '')],
    str: [+own.AttributeBaseStrength, +own.AttributeStrengthGain],
    agi: [+own.AttributeBaseAgility, +own.AttributeAgilityGain],
    int: [+own.AttributeBaseIntelligence, +own.AttributeIntelligenceGain],
    health: +own.StatusHealth,
    mana: +own.StatusMana,
    armor: +own.ArmorPhysical,
    magic: +own.MagicalResistance,
    damage: (+own.AttackDamageMin + +own.AttackDamageMax) / 2,
    haste: +own.BaseAttackSpeed,
    rate: +own.AttackRate,
    range: +own.AttackRange,
    melee: own.AttackCapabilities.includes('MELEE'),
    speed: +own.MovementSpeed,
  };
}
const baseHero = Object.values(await read(`${scripts}/npc/heroes/npc_dota_hero_base.txt`).then(pairs))[0]
  .npc_dota_hero_base;

const relicValues = Object.fromEntries(
  Object.entries(Object.values(relics)[0]).map(([key, item]) => [
    key.replace('item_dark_carnival_relic_', ''),
    valuesOf(item),
  ]),
);
/** What a souvenir always adds, and what it adds each time: after a fight, or for a captain. */
const adds = {
  jaw_of_the_vile: { lifesteal: 'lifesteal_pct' },
  spectral_prowlers: { speedPct: 'bonus_movement_speed_pct' },
};
const grows = {
  old_pebble: {
    armor: 'bonus_armor',
    damage: 'bonus_damage',
    speed: 'move_speed',
    hastePct: '-attack_speed_reduction',
  },
  jaw_of_the_vile: { health: 'health_per_captain_kill' },
  training_scope: { agi: 'captain_agility_gain' },
  squirrel_scope: { spell: 'spell_amp_per_captain' },
  curiosity: { damage: 'curiosity_attack_damage' },
  kraken_shell: { range: 'fish_attack_range' },
};
const filled = (key, from) =>
  from &&
  Object.fromEntries(
    Object.entries(from).map(([stat, name]) => {
      const value = relicValues[key][name.replace('-', '')];
      if (!value) throw new Error(`${key} has no ${name}`);
      return [stat, name.startsWith('-') ? -value : value];
    }),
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
/** The augments most of a hero's winners look for: the skill, and what of it grows. */
function augmentsOf(key, runsOf) {
  const found = [];
  for (const { augment, rate, n } of runsOf.augments) {
    if (found.length === 5 || n < 200) break;
    const skill = abilityNames
      .map(([one]) => one.replace('dota_tooltip_ability_', ''))
      .filter((one) => one.startsWith(`${key}_`) && augment.toLowerCase().startsWith(`${one}_`))
      .sort((a, b) => b.length - a.length)
      .at(0);
    if (!skill) continue;
    const what = augmentKinds.find(([pattern]) => pattern.test(augment.slice(skill.length)))?.[1] ?? 'power';
    if (found.some((one) => one.skill === skill && one.what === what)) continue;
    found.push({ skill: abilityOf(skill), what, share: Math.round(rate * 100) });
  }
  return found;
}
/** The souvenirs a hero may take first, the best known ones, with how often those runs were won. */
const firstSouvenirs = (runsOf) =>
  (runsOf.dialogs.DoorPrize ?? [])
    .filter(({ picked }) => picked >= 100)
    .sort((a, b) => b.wr - a.wr)
    .map(({ option, pick_rate, wr }) => ({ key: option, share: Math.round(pick_rate * 100), winRate: share(wr) }));

const stats = Object.fromEntries(
  await Promise.all(
    Object.values(pool)
      .filter((one) => one?.m_sHeroName)
      .map(({ m_sHeroName }) => m_sHeroName.replace('npc_dota_hero_', ''))
      .map(async (key) => [key, await statsOf(key)]),
  ),
);
const heroes = [];
const offeredTo = {};
for (const one of Object.values(pool).filter((one) => one?.m_sHeroName)) {
  const key = one.m_sHeroName.replace('npc_dota_hero_', '');
  const found = meta.heroes[one.m_sHeroName];
  const offered = new Set([...one.m_Items.m_vecItemNames, ...one.m_Antiques.m_vecItemNames].map(strip));
  const { all } = found;
  const high = buildOf(found[levels.high], offered);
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
    stats: stats[key],
    skills: found[levels.high].skill_builds[0].order.map(abilityOf),
    augments: augmentsOf(key, found[levels.high]),
    souvenirs: firstSouvenirs(found[levels.high]),
    low: buildOf(found[levels.low], offered),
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
      by: hero
        ? []
        : by
            .sort((a, b) => b.more - a.more)
            .slice(0, 4)
            .filter((one) => one.more > 0),
      ...(adds[key] && { adds: filled(key, adds[key]) }),
      ...(grows[key] && { grows: filled(key, grows[key]) }),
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

// Everything that is shown needs its parts, and an item that is built out of another needs that one too.
const items = Object.fromEntries(
  await Promise.all(
    [...used].sort().map(async (key) => [
      key,
      {
        name: named3(`DOTA_Tooltip_ability_item_${key}`),
        cost: costOf(key),
        picture: await pictureOf(key),
        ...(raw(`item_${key}`).IsAntique === '1' && { event: true }),
        gives: givenBy(key),
        parts: partsOf(key).map((part) => ({
          key: part,
          name: named3(`DOTA_Tooltip_ability_item_${part}`),
          cost: costOf(part),
        })),
      },
    ]),
  ),
);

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
  winRate: share(meta.difficulties.all.wr),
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
    point: [unlocks.m_nBlessingLevelBaseCost, unlocks.m_nBlessingLevelCostPerLevel],
  },
  difficulties,
  stages,
  paths,
  upgradeNames,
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
