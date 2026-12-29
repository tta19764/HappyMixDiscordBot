// Collects the facts of the Barotrauma wiki from an installed game:
//   node tools/baro-wiki.mjs "<folder of the game>"
// Only facts (numbers, recipes, who treats what) and the official English and Russian names are taken; no texts. The
// pictures come from baro-items.mjs and baro-creatures.mjs. The Ukrainian names and all the sentences are ours, in
// src/HappyMix.Application/Barotrauma/wiki.words.json.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { all, dlc, files, game, kid, kids, parse, plain, prefabs, read, sources } from './baro-game.mjs';

const out = new URL('../src/HappyMix.Application/Barotrauma/wiki.json', import.meta.url);

const list = (value) => (value ? value.split(',').map((one) => one.trim().toLowerCase()).filter(Boolean) : []);
const number = (value, otherwise = 0) => (value === undefined || Number.isNaN(+value) ? otherwise : +value);
const round = (value) => Math.round(value * 100) / 100;

function texts(language) {
  const found = new Map();
  for (const folder of [join(game, 'Content/Texts', language), join(dlc, 'Content/Texts', language)])
    for (const file of readdirSync(folder)) for (const { tag, text } of read(join(folder, file)).in) if (!found.has(tag)) found.set(tag, plain(text.trim()));
  return found;
}
const english = texts('English');
const russian = texts('Russian');
const name = (...keys) => {
  for (const key of keys) if (key && english.get(key.toLowerCase())) return { en: english.get(key.toLowerCase()), ru: russian.get(key.toLowerCase()) };
};

/** A variant has what its base has, unless it says otherwise. */
function whole(node, from, depth = 0) {
  const base = node.at.variantof && depth < 5 && from.get(node.at.variantof.toLowerCase());
  if (!base) return node;
  const parent = whole(base, from, depth + 1);
  const own = new Set(node.in.map(({ tag }) => tag));
  return { ...node, at: { ...parent.at, ...node.at }, in: [...parent.in.filter(({ tag }) => !own.has(tag)), ...node.in] };
}


// ---- items
const itemPrefabs = prefabs('item');
const items = new Map([...itemPrefabs.values()].map((node) => [node.id, whole(node, itemPrefabs)]));
const itemName = (node) => name(`entityname.${node.at.nameidentifier}`, node.at.nameidentifier, `entityname.${node.id}`) ?? (node.at.name ? { en: node.at.name } : undefined);
const hidden = /wrecked|legacy|decorative|hidden|thalamus/i;
const useful = (node) =>
  itemName(node) && !hidden.test(node.at.category ?? '') && node.at.hideinmenus !== 'true' && kids(node, 'fabricate', 'price', 'deconstruct', 'suitabletreatment').length > 0;

/** Clothes of the same name come in many cuts; one of them is enough. */
const same = new Map();
const chosen = new Map();
for (const node of items.values()) {
  if (!useful(node)) continue;
  const { en } = itemName(node);
  if (same.has(en)) chosen.set(node.id, same.get(en));
  else {
    same.set(en, node.id);
    chosen.set(node.id, node.id);
  }
}
/** Another item, or any of those with a tag. */
function named(id) {
  id = id.toLowerCase();
  if (chosen.has(id)) return [chosen.get(id)];
  return [...new Set([...items.values()].filter((node) => list(node.at.tags).includes(id)).map((node) => chosen.get(node.id)).filter(Boolean))];
}
const parts = (nodes) => {
  const found = new Map();
  for (const { at } of nodes) {
    const ids = [...new Set(list(at.identifier ?? at.identifiers ?? at.tag ?? at.tags).flatMap(named))].slice(0, 6);
    if (ids.length) {
      const key = ids.join();
      found.set(key, { of: ids, count: (found.get(key)?.count ?? 0) + number(at.amount ?? at.count, 1) });
    }
  }
  return [...found.values()];
};
const skills = (node) => kids(node, 'requiredskill').map(({ at }) => ({ skill: at.identifier.toLowerCase(), level: Math.round(number(at.level)) }));
function shops(node) {
  const price = kid(node, 'price');
  if (!price) return {};
  const everywhere = (price.at.soldeverywhere ?? price.at.sold ?? 'true') !== 'false';
  const sold = kids(price, 'price').filter(({ at }) => (at.sold ?? String(everywhere)) !== 'false' && at.storeidentifier);
  const stores = new Set(sold.flatMap(({ at }) => list(at.storeidentifier.replaceAll(';', ','))).map(shopOf).filter((shop) => shop !== 'tutorial'));
  return {
    price: number(price.at.baseprice),
    stores: shopOrder.filter((shop) => stores.has(shop)),
    level: Math.min(...sold.map(({ at }) => number(at.minleveldifficulty ?? price.at.minleveldifficulty))),
    trust: sold.length > 0 && sold.every((shop) => kid(shop, 'reputation')),
  };
}
const shopOrder = ['outpost', 'city', 'research', 'military', 'mine', 'medical', 'engineering', 'armory', 'nightclub', 'clown', 'husk', 'newiapetus', 'uusiturcu', 'descendants', 'playeroutpost'];
/** All the shops of the Descendants stand in the same outposts; only their arms dealer has the "advanced" goods. */
function shopOf(id) {
  const shop = id.replace('merchant', '');
  const found = /descendants$|^armoryadvanced$/.test(shop) ? 'descendants' : shop;
  if (found !== 'tutorial' && !shopOrder.includes(found)) throw new Error(`A new shop: ${id}`);
  return found;
}

// ---- where things lie
const biomes = ['coldcaverns', 'europanridge', 'theaphoticplateau', 'thegreatsea', 'hydrothermalwastes'];
/** Kinds of levels that are not named after their biome. */
const special = { plateaugarden: 'theaphoticplateau' };
/** Where on the way it grows on the walls. What a level leaves out comes from its biome, then from the common line. */
function ores(node) {
  const lines = new Map(kids(kid(node, 'levelresource'), 'commonness').filter(({ at }) => at.fixedquantity !== 'true').map(({ at }) => [(at.leveltype ?? '').toLowerCase(), at]));
  for (const type of lines.keys()) if (type && !biomes.includes(type) && !special[type]) throw new Error(`A new kind of level: ${type}`);
  return biomes.flatMap((biome) => {
    const levels = [biome, ...Object.keys(special).filter((type) => special[type] === biome && lines.has(type))];
    const places = new Set(levels.flatMap((level) => {
      const line = { ...lines.get(''), commonness: undefined, ...lines.get(biome), ...lines.get(level) };
      const wall = number(line.commonness ?? lines.get('')?.commonness);
      return [wall > 0 && 'wall', number(line.cavecommonness, wall) > 0 && 'cave', number(line.abysscommonness) > 0 && 'abyss'].filter(Boolean);
    }));
    return places.size ? [{ biome, places: ['wall', 'cave', 'abyss'].filter((place) => places.has(place)) }] : [];
  });
}
const cabinets = new Map(sources.flatMap(([folder]) => files(folder, 'containertag')).flatMap((file) => read(file).in).map(({ at }) => [at.identifier.toLowerCase(), at.category.toLowerCase()]));
const placeOf = (tag) =>
  ({ wreck: 'wreck', ruins: 'ruins', beaconstation: 'beacon', abandonedoutpost: 'abandoned', enemysubmarine: 'pirate' })[cabinets.get(tag)] ??
  ['wreck', 'ruin', 'beacon', 'abandoned', 'pirate'].map((one) => tag.startsWith(one) && one.replace('ruin', 'ruins')).find(Boolean) ??
  (/^outpost/.test(tag) ? 'outpost' : undefined);
/** In whose cabinets the game itself puts it; most lines only say where the crew should keep it. */
function loot(node) {
  const places = new Set(kids(node, 'preferredcontainer').filter(({ at }) => at.notcampaign !== 'true').flatMap(({ at }) => {
    const amount = Math.max(number(at.amount), number(at.maxamount), number(at.minamount));
    const chance = at.spawnprobability === undefined ? amount : number(at.spawnprobability);
    return chance > 0 ? [...list(at.primary), ...list(at.secondary)].map(placeOf) : [];
  }));
  return ['wreck', 'ruins', 'beacon', 'abandoned', 'pirate', 'outpost'].filter((place) => places.has(place));
}
/** What it is grown from. */
const seeds = new Map();
for (const node of items.values())
  for (const { at } of ['growable', 'growableresourcegeneratorcomponent'].flatMap((tag) => all(node, tag)).flatMap((plant) => kids(plant, 'produceditem')))
    for (const product of named(at.identifier ?? '')) for (const seed of named(node.id)) seeds.set(product, [...new Set([...(seeds.get(product) ?? []), seed])]);
const kinds = [
  [/medical/i, 'medical'], [/weapon/i, 'weapon'], [/diving/i, 'diving'], [/fuel/i, 'material'], [/material/i, 'material'],
  [/electrical/i, 'electrical'], [/machine/i, 'electrical'], [/alien/i, 'alien'], [/equipment/i, 'equipment'], [/./, 'misc'],
];
const wikiItems = [...new Set(chosen.values())].map((id) => {
  const node = items.get(id);
  const { price, stores, level, trust } = shops(node);
  const taken = kid(node, 'deconstruct');
  return {
    id,
    name: itemName(node),
    kind: kinds.find(([test]) => test.test(node.at.category || 'misc'))[1],
    dlc: node.extra,
    price,
    stores,
    level,
    trust,
    plant: list(node.at.tags).includes('plant'),
    ores: ores(node),
    loot: loot(node),
    seeds: seeds.get(id) ?? [],
    made: kids(node, 'fabricate').map((way) => ({
      at: list(way.at.suitablefabricators),
      time: number(way.at.requiredtime),
      count: number(way.at.amount, 1),
      money: number(way.at.requiredmoney),
      learned: way.at.requiresrecipe === 'true',
      skills: skills(way),
      from: parts(kids(way, 'requireditem', 'item')),
    })),
    into: parts(kids(taken, 'item', 'requireditem')),
    lottery: taken?.at.chooserandom === 'true',
    helps: kids(node, 'suitabletreatment').map(({ at }) => ({ what: (at.identifier ?? at.type).toLowerCase(), much: number(at.suitability) })),
  };
});

// ---- plants
/** The rules of the game's Growable and Planter: a box holds 100 of water and of fertilizer, and both checks come once a second. */
const productEvery = 11;
const breathes = 700;
const share = (value, otherwise) => Math.round(number(value, otherwise) * 100);
const plants = [...items.values()].filter((node) => kid(node, 'growable') && !hidden.test(node.at.category ?? '')).map((node) => {
  const { at, in: inside } = kid(node, 'growable');
  const vines = number(at.maximumvines, 32);
  const every = Math.floor(at.growthspeed ? 1 / number(at.growthspeed) : 10) + 1;
  const chance = number(at.productspawnchance, 0.01);
  const drinks = number(at.waterusedpervine, 0.0015) * vines;
  const perHour = (3600 / productEvery) * chance;
  const fruits = inside.filter(({ tag }) => tag === 'produceditem').map((fruit) => ({
    item: fruit.at.identifier.toLowerCase(),
    eats: number(fruit.at.fertilizerconsumedperfruiting),
    worst: share(fruit.at.probabilityatmincondition ?? fruit.at.probability, 1),
    best: share(fruit.at.probabilityatmaxcondition ?? fruit.at.probability, 1),
  }));
  const eats = number(at.fertilizerusedpervine, 0.0008) * vines + (perHour / 3600) * (fruits[0]?.eats ?? 0);
  const water = { from: share(at.toodrythreshold, 0.2), to: share(at.overwaterthreshold, 1) };
  const feed = { from: share(at.underfertilizedthreshold, 0.1), to: share(at.overfertilizedthreshold, 1) };
  const salt = number(at.salinityeffect, -0.35);
  return {
    id: node.id,
    large: number(at.minimumplantersize, 1) > 1,
    water,
    feed,
    light: { from: number(at.notenoughlightdamage) > 0 ? number(at.notenoughlightthreshold) : 0, to: number(at.toomuchlightdamage) > 0 ? number(at.toomuchlightthreshold, 100) : null },
    salt: salt > 0 ? 'good' : salt < 0 ? 'bad' : 'none',
    first: Math.round((Math.max(2, Math.ceil(vines * number(at.requiredvinepercentageforproducts, 0.3))) * every) / 60),
    full: Math.round((vines * every) / 60),
    perHour: Math.round(perHour * 10) / 10,
    drinks: round(drinks),
    waterLasts: round((water.to - water.from) / drinks / 60),
    feedLasts: round((feed.to - feed.from) / eats / 60),
    breathes: Math.floor((number(at.oxygenpervine, 15) * vines) / breathes),
    fruits: fruits.map(({ item, worst, best }) => ({ item, worst, best })),
  };
});

// ---- afflictions
const afflictionPrefabs = prefabs('afflictions');
const afflictions = [...afflictionPrefabs.values()].map((node) => ({
  id: node.id,
  type: (node.at.type ?? node.id).toLowerCase(),
  name: name(`afflictionname.${node.at.translationoverride ?? node.at.nameidentifier ?? node.id}`, node.at.nameidentifier, `afflictionname.${node.id}`) ?? (node.at.name ? { en: node.at.name } : undefined),
  dlc: node.extra,
  buff: node.at.isbuff === 'true',
  limb: node.at.limbspecific === 'true',
  most: number(node.at.maxstrength, 100),
  heals: [...new Set(kids(node, 'effect').map(({ at }) => number(at.strengthchange)))].some((change) => change < 0),
  hurts: kids(node, 'effect').some(({ at }) => number(at.maxvitalitydecrease) > 0),
}));

// ---- creatures

const beasts = new Map();
for (const [folder, extra] of sources)
  for (const file of files(folder, 'character')) {
    const root = read(file);
    const node = root.tag === 'override' ? root.in[0] : root;
    beasts.set((node.at.speciesname ?? '').toLowerCase(), { node, extra, folder: join(file, '..') });
  }
const scaled = (value, base) => (value?.startsWith?.('*') ? number(value.slice(1)) * base : number(value, base));
function ragdoll({ folder }) {
  const at = join(folder, 'Ragdolls');
  return existsSync(at) ? readdirSync(at).filter((file) => file.endsWith('.xml')).map((file) => read(join(at, file)))[0] : undefined;
}
function beast(id, depth = 0) {
  const own = beasts.get(id);
  if (!own || depth > 3) return;
  const from = own.node.at.variantof ?? own.node.at.inherit;
  const base = from && beast(from.toLowerCase(), depth + 1);
  const health = kid(own.node, 'health');
  const bones = ragdoll(own);
  const attacks = [...(bones ? all(bones, 'attack') : []), ...all(own.node, 'attack')];
  const given = [...new Set(attacks.flatMap((attack) => all(attack, 'affliction')).map(({ at }) => at.identifier?.toLowerCase()).filter(Boolean))];
  const loot = kids(own.node, 'inventory').flatMap((bag) => kids(bag, 'item').map((item) => ({ ...item, at: { ...item.at, amount: '1' } })));
  const lootIds = [...new Set(parts(loot).flatMap(({ of }) => of))];
  return {
    id,
    group: (own.node.at.group || base?.group || '').toLowerCase(),
    name: name(`character.${own.node.at.speciestranslationoverride || id}`, `character.${id}`) ?? base?.name,
    dlc: own.extra,
    health: scaled(health?.at.vitality, base?.health ?? 100),
    hull: Math.max(base?.hull ?? 0, ...attacks.map(({ at }) => number(at.structuredamage))),
    enters: bones ? (bones.at.canentersubmarine ?? 'true').toLowerCase() === 'true' : (base?.enters ?? false),
    gives: given.length ? given : (base?.gives ?? []),
    loot: lootIds.length ? lootIds : (base?.loot ?? []),
  };
}
const creatures = [...beasts.keys()].filter((id) => id && !/^legacy|^human$/.test(id)).map((id) => beast(id));

// ---- jobs and talents
const jobs = files(game, 'jobs').flatMap((file) => read(file).in).filter(({ at }) => at.identifier).map((node) => ({
  id: node.at.identifier.toLowerCase(),
  name: name(`jobname.${node.at.identifier}`),
  health: number(node.at.vitalitymodifier),
  skills: kids(kid(node, 'skills'), 'skill').map(({ at }) => ({ skill: at.identifier.toLowerCase(), level: at.level.split(',').map(Number), main: at.primary === 'true' })),
  gear: [...new Set((kid(node, 'itemset')?.in ?? []).flatMap((item) => (item.at.identifier && item.at.gamemode !== 'PvP' ? named(item.at.identifier) : [])))],
}));
const talentNodes = new Map(sources.flatMap(([folder]) => files(folder, 'talents')).flatMap((file) => read(file).in).filter(({ at }) => at.identifier).map((node) => [node.at.identifier.toLowerCase(), node]));
const trees = sources.flatMap(([folder]) => files(folder, 'talenttrees')).flatMap((file) => read(file).in).map((tree) => ({
  job: tree.at.jobidentifier.toLowerCase(),
  trees: kids(tree, 'subtree').map((branch) => ({
    id: branch.at.identifier.toLowerCase(),
    name: name(branch.at.nameidentifier, `talenttree.${branch.at.identifier}`),
    type: branch.at.type.toLowerCase(),
    steps: kids(branch, 'talentoptions').map((step) => ({
      pick: number(step.at.requiredtalents ?? step.at.maxchosentalents, 1),
      of: all(step, 'talentoption').map(({ at }) => at.identifier.toLowerCase()),
    })),
  })),
}));
const talents = trees.flatMap(({ trees: branches }) => branches.flatMap(({ steps }) => steps.flatMap(({ of }) => of))).filter((id, index, ids) => ids.indexOf(id) === index).map((id) => {
  const node = talentNodes.get(id);
  return {
    id,
    name: name(node?.at.nameidentifier, `talentname.${node?.at.nameidentifier ?? id}`, `talentname.${id}`),
    recipes: [...new Set((node ? all(node, 'addedrecipe') : []).flatMap(({ at }) => named(at.itemidentifier ?? at.identifier ?? '')))],
  };
});

// ---- submarines
const guns = /^(turrethardpoint|coilgun|railgun|pulselaser|chaingun|flakcannon|doublecoilgun|depthchargetube|largeweaponhardpoint|.*hardpoint.*)$/;
const submarines = sources.flatMap(([folder, extra]) => files(folder, 'submarine').map((file) => {
  const text = gunzipSync(readFileSync(file)).toString('utf8');
  const head = parse(`${text.slice(0, text.indexOf('>') + 1).replace(/previewimage="[^"]*"/, '')}</Submarine>`).at;
  const counts = {};
  for (const [, id] of text.matchAll(/<Item\b[^>]*?\bidentifier="([^"]+)"/g)) if (guns.test(id)) counts[id] = (counts[id] ?? 0) + 1;
  return { head, counts, extra, file };
}));

// ---- our words, and the file
const words = JSON.parse(readFileSync(new URL('wiki.words.json', out), 'utf8'));
const missing = [];
/** The official name when there is one; Ukrainian is ours. */
function full(official, own, id) {
  if (!own?.uk) missing.push(id);
  const en = own?.en ?? official?.en ?? id;
  return { en, uk: own?.uk ?? en, ru: own?.ru ?? official?.ru ?? en };
}
const version = (file) => all({ in: [read(file)] }, 'contentpackage')[0].at;

/** Our own advice; the kind is its heading. */
const advised = (list = []) => list.map(({ kind, en, uk, ru }) => ({ kind, text: { en, uk, ru } }));
const beastly = creatures.filter(({ id }) => words.creatures[id]).map((one) => {
  // Spikes, clouds and arms are items of their own in the files, so what they do is added by hand.
  const { gives = [], hull = 0, best = [], advice } = words.creatures[one.id];
  return { ...one, hull: Math.max(one.hull, hull), gives: [...new Set([...one.gives, ...gives])], best, advice: advised(advice) };
});
const used = new Set(wikiItems.filter(({ made, stores, helps }) => made.length || stores?.length || helps.length).map(({ id }) => id));
for (const { id, made, into } of wikiItems) if (used.has(id)) for (const { of } of [...made.flatMap(({ from }) => from), ...into]) for (const part of of) used.add(part);
for (const { loot } of beastly) for (const id of loot) used.add(id);
for (const { recipes } of talents) for (const id of recipes) used.add(id);
for (const { gear } of jobs) for (const id of gear) used.add(id);
for (const { id, fruits } of plants) for (const one of [id, ...fruits.map(({ item }) => item)]) used.add(one);

const wiki = {
  game: version(join(game, 'Content/ContentPackages/Vanilla.xml')).gameversion,
  dlc: existsSync(dlc) ? version(join(dlc, 'filelist.xml')).modversion : null,
  jobs: trees.map(({ job, trees: branches }) => {
    const { skills: known, gear } = jobs.find(({ id }) => id === job);
    return {
      id: job,
      skills: known.map(({ skill, level, main }) => ({ skill, from: Math.round(level[0]), to: Math.round(level.at(-1)), main })).sort((one, other) => other.to - one.to),
      gear: gear.filter((id) => used.has(id)),
      trees: branches.map(({ id, name: official, steps }) => ({ id, name: full(official, { uk: words.trees[id] }, id), steps })),
    };
  }),
  talents: talents.map(({ id, name: official, recipes }) => ({ id, name: full(official, words.talents[id], id), text: words.talents[id]?.text, recipes })),
  items: wikiItems.filter(({ id }) => used.has(id)).map(({ id, name: official, kind, dlc: extra, price, stores, level, trust, plant, ores: found, loot: places, seeds: from, made, into, lottery }) => ({
    id,
    name: full(id === 'geneticmaterialcrawler' ? { en: 'Genetic Material', ru: 'Генетический материал' } : official, { uk: words.items[id] }, id),
    kind,
    dlc: extra,
    price: price ?? null,
    sold: !!stores?.length,
    made: made.map(({ at, time, count, learned, skills: needs, from }) => ({ at: at[0] ?? 'fabricator', time, count, learned, skills: needs, from })),
    into,
    lottery,
    where:
      stores?.length || found.length || places.length || from.length
        ? { stores: stores ?? [], level: stores?.length && level > 0 ? level : null, trust: !!trust, plant, ores: found, loot: places, seeds: from.filter((seed) => used.has(seed)) }
        : null,
  })),
  afflictions: Object.keys(words.afflictions).map((id) => {
    const one = afflictions.find((affliction) => affliction.id === id);
    const cures = new Map();
    for (const { id: item, helps } of wikiItems)
      for (const { what, much } of helps) if ((what === id || what === one.type) && much > 0 && used.has(item)) cures.set(item, Math.max(much, cures.get(item) ?? 0));
    return {
      id,
      name: full(one.name, words.afflictions[id], id),
      text: words.afflictions[id].text,
      dlc: one.dlc,
      cures: [...cures].sort(([, one], [, other]) => other - one).map(([item]) => item),
      from: beastly.filter(({ gives }) => gives.includes(id)).map((creature) => creature.id),
    };
  }),
  creatures: beastly.map(({ id, name: official, dlc: extra, health, hull, enters, gives, loot, advice, best }) => ({
    id, name: full(official, words.creatures[id], id), text: words.creatures[id].text, dlc: extra, health, hull, enters,
    gives: gives.filter((affliction) => words.afflictions[affliction]), loot, advice, best,
  })),
  submarines: submarines.filter(({ head }) => head.type === 'Player' && !/hideinmenus/i.test(head.tags)).map(({ head, counts, extra }) => ({
    id: head.name.toLowerCase(),
    name: english.get(`submarine.name.${head.name.toLowerCase()}`) ?? head.name,
    dlc: extra,
    kind: (head.class && head.class !== 'Undefined' ? head.class : 'shuttle').toLowerCase(),
    tier: number(head.tier, 1),
    price: number(head.price),
    crewFrom: number(head.recommendedcrewsizemin),
    crewTo: number(head.recommendedcrewsizemax),
    cargo: number(head.cargocapacity),
    // 80 units of the editor are a meter, as in the game's shop.
    length: Math.round(number(head.dimensions.split(',')[0]) / 80),
    height: Math.round(number(head.dimensions.split(',')[1]) / 80),
    guns: Object.values(counts).reduce((sum, count) => sum + count, 0),
    advice: advised(words.submarines[head.name.toLowerCase()]?.advice),
  })),
  ruins: words.ruins,
  plants: plants.map((plant) => {
    if (!words.plants[plant.id]) throw new Error(`No words for a plant: ${plant.id}`);
    return { ...plant, text: words.plants[plant.id] };
  }),
  garden: words.garden,
};
for (const { id, best } of wiki.creatures) for (const item of best) if (!used.has(item)) throw new Error(`The advice on ${id} names an unknown item: ${item}`);
for (const { id, advice } of [...wiki.creatures, ...wiki.submarines]) if (!advice.length) console.log(`No advice yet: ${id}`);
for (const { id, items: tools } of [...wiki.ruins, ...wiki.garden]) for (const tool of tools) if (!used.has(tool)) throw new Error(`The chapter ${id} names an unknown item: ${tool}`);
const lines = (value) => (Array.isArray(value) ? `[\n${value.map((one) => `    ${JSON.stringify(one)}`).join(',\n')}\n  ]` : JSON.stringify(value));
writeFileSync(out, `{\n${Object.entries(wiki).map(([key, value]) => `  ${JSON.stringify(key)}: ${lines(value)}`).join(',\n')}\n}\n`);
console.log(Object.entries(wiki).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.length : value}`).join(', '));
if (missing.length) console.log(`No Ukrainian name yet: ${[...new Set(missing)].join(' ')}`);
