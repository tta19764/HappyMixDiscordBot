// Collects the facts of the guide for a Dota 2 event and writes src/HappyMix.Web/src/features/dota-event/facts.json:
//   node tools/dota-event.mjs
// Names, prices, recipes, stages and bosses come from the game's own files, which SteamDatabase keeps on GitHub. What
// winning teams buy comes from github.com/madonchik123/dc-build-brain, whose owner allows it if the project is named.
// Only facts are taken. The sentences are ours, in words.json next to the facts; docs/DOTA_EVENT.md tells how to
// replace both for the next event.
import { writeFileSync } from 'node:fs';

const game = 'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/master/game';
const addon = `${game}/dota_addons/dark_carnival`;
const scripts = `${game}/dota/pak01_dir/scripts`;
const texts = `${game}/dota/pak01_dir/resource/localization`;
const runs = 'https://raw.githubusercontent.com/madonchik123/dc-build-brain/dc-brain-data/meta.json';
const pictures = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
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
  return (await answer.text()).replace(/^\uFEFF/, '');
};

/** "key" "value" and "key" { … }, as most of the game's files are. */
function pairs(text) {
  const tokens = text.replace(/^#base.*$/gm, '').replace(/^([^"\n]*(?:"[^"\n]*"[^"\n]*)*?)\/\/.*$/gm, '$1').matchAll(/"((?:[^"\\]|\\.)*)"|([{}])/g);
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
  new Map([...text.matchAll(/^\s*"([^"]+)"\s+"((?:[^"\\]|\\.)*)"/gm)].map(([, key, value]) => [key.replace(/:\w+$/, '').toLowerCase(), value]));

const [baseItems, ownItems, levelItems, units, mode, pool, unlocks, fights, ...named] = await Promise.all([
  read(`${scripts}/npc/items.txt`).then(pairs),
  read(`${addon}/scripts/npc/npc_items_custom.txt`).then(pairs),
  read(`${addon}/scripts/npc/npc_items_levels_override.txt`).then(pairs),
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

const words = new Map(named.flatMap((one) => [...one]));
const word = (key) => {
  const found = words.get(key.toLowerCase());
  if (!found) throw new Error(`No name for ${key}`);
  return found;
};

const files = [baseItems, ownItems, levelItems].map((file) => Object.values(file)[0]);
const raw = (key) => Object.assign({}, ...files.map((file) => file[key]));
const costOf = (key) => Number(raw(`item_${key}`).ItemCost ?? 0);
const partsOf = (key) => {
  const recipe = raw(`item_recipe_${key}`);
  // The event sells some items whole, so their recipes are switched off.
  const [first] = recipe.IsObsolete === '1' ? [] : Object.values(recipe.ItemRequirements ?? {});
  return first ? first.split(';').filter(Boolean).map((part) => part.replace(/^item_|\*$/g, '')) : [];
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
  return { games: runsOf.games, winRate: share(runsOf.wr), items, first, swaps: other };
}

const locked = new Map(unlocks.m_vecHeroUnlocks.map((one) => [one.strHero, one]));
const heroName = (key) => word(`npc_dota_hero_${key}`);
const souvenir = (key) => word(`DOTA_Tooltip_ability_item_dark_carnival_relic_${key}`);

const heroes = Object.values(pool)
  .filter((one) => one?.m_sHeroName)
  .map((one) => {
    const key = one.m_sHeroName.replace('npc_dota_hero_', '');
    const found = meta.heroes[one.m_sHeroName];
    const offered = new Set([...one.m_Items.m_vecItemNames, ...one.m_Antiques.m_vecItemNames].map(strip));
    const { all } = found;
    const high = buildOf(found[levels.high], offered);
    return {
      key,
      name: heroName(key),
      kind: kindOf(high),
      cogs: locked.get(key)?.nCost ?? 0,
      story: Boolean(locked.get(key)?.bRequiresAct2Chapter2),
      games: all.games,
      winRate: share(all.wr),
      low: buildOf(found[levels.low], offered),
      high,
      souvenirs: all.souvenirs
        .filter(({ rate }) => rate >= 0.05)
        .sort((a, b) => b.wr - a.wr)
        .slice(0, 3)
        .map((it) => ({ name: souvenir(it.souvenir), winRate: share(it.wr) })),
      partners: all.teammates
        .filter(({ n }) => n >= 200)
        .sort((a, b) => b.wr - a.wr)
        .slice(0, 3)
        .map(({ hero, wr }) => ({ hero: hero.replace('npc_dota_hero_', ''), winRate: share(wr) })),
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

// Everything that is shown needs its parts, and an item that is built out of another needs that one too.
const items = {};
for (const key of [...used].sort()) {
  const item = raw(`item_${key}`);
  items[key] = {
    name: word(`DOTA_Tooltip_ability_item_${key}`),
    cost: costOf(key),
    picture: await pictureOf(key),
    ...(item.IsAntique === '1' && { event: true }),
    parts: partsOf(key).map((part) => ({ key: part, name: word(`DOTA_Tooltip_ability_item_${part}`), cost: costOf(part) })),
  };
}

const own = mode.dark_carnival_act2;
const troops = Object.values(units)[0];
const boss = (encounter) => {
  const unit = encounter.includes('cogliacci')
    ? 'npc_dota_boss_cogliacci'
    : `npc_dota_${encounter.replace(/^combat_\d+_/, '')}`;
  const { StatusHealth, ArmorPhysical, MagicalResistance } = troops[unit];
  return { name: word(unit), health: +StatusHealth, armor: +ArmorPhysical, magic: +MagicalResistance };
};
/** The strongest three of those who come, the strongest first. */
const enemiesOf = (encounter) => {
  const found = new Set([...JSON.stringify(fights[encounter]).matchAll(/"m_sEnemyName":"([^"]+)"/g)].map(([, unit]) => unit));
  return [...found]
    .map((unit) => ({ name: word(unit), health: +(troops[unit]?.StatusHealth ?? 0) }))
    .sort((a, b) => b.health - a.health)
    .slice(0, 3);
};
// The first room only starts the run. The last fight has no pool of gold of its own.
const stages = own.m_vecRounds.slice(1, own.m_vecRoundNameLocTokens.length + 1).map((round, index) => {
  const encounters = round.m_vecEncounterNames ?? [];
  const kind = index === 13 || index === 14 ? 'final' : encounters[0]?.startsWith('bonus') ? 'show' : [3, 8].includes(index) ? 'boss' : 'fight';
  return {
    name: word(own.m_vecRoundNameLocTokens[index]),
    kind,
    gold: round.m_nPerPlayerGoldPool ?? 0,
    shop: round.m_nShopMaxItemCost ?? 0,
    reroll: round.m_nRerollBaseCost ?? 0,
    arenas: encounters.map((one) => ({
      key: one,
      name: word(one),
      ...((kind === 'boss' || kind === 'final') && { boss: boss(one) }),
      ...(kind === 'fight' && { seconds: fights[one].m_nDuration, enemies: enemiesOf(one) }),
    })),
  };
});

const difficulties = [0, 1, 2, 3, 4, 'infinite_nolevel'].map((level, index) => ({
  name: word(`DOTA_DarkCarnivalGameMode_AscensionName_${level}`),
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
    cogs: [own.m_nCarnivalTicketsForFirstForm, own.m_nCarnivalTicketsForSecondForm, own.m_nCarnivalTicketsForAscensionUnlock],
    cogsMore: [own.m_flCarnivalTicketsBonusPctPerAscensionLevel, unlocks.m_nPartyBonusPctPerMember],
    point: [unlocks.m_nBlessingLevelBaseCost, unlocks.m_nBlessingLevelCostPerLevel],
  },
  difficulties,
  stages,
  heroes,
  items,
};
writeFileSync(out, `${JSON.stringify(facts, null, 1)}\n`);
console.log(`${heroes.length} heroes, ${Object.keys(items).length} items, ${stages.length} stages, ${facts.runs} runs`);
