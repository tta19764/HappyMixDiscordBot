import type { TextKey } from '@/lib/textKey';
import { type Gives, heroOf, item, items, type Run, rules, type Stat, souvenirs, stages } from './event';
import { openSteps } from './upgrades';

/** What a hero has with their level, upgrades, souvenirs and items. The rules are those of Dota 2, patch 7.42. */
const perStr = 20;
const perInt = 12;
const magicPerInt = 0.125;
const agiPerArmor = 6;
/** A hero of all three attributes gets less damage from each, but from every one. */
const perAny = 0.45;
const fastest = 550;
const haste = { least: 20, most: 700 };

/** What an upgrade adds to. The ones not here are about gold, lives and the shop. */
const upgrades: Record<string, Stat> = {
  bonus_primary_stat: 'main',
  bonus_all_stat: 'all',
  bonus_armor: 'armor',
  bonus_magic_resistance: 'magic',
  bonus_movement_speed: 'speed',
  bonus_movement_speed_pct: 'speedPct',
  bonus_evasion: 'evasion',
  bonus_attack_damage: 'damage',
  bonus_attack_speed: 'haste',
  bonus_attack_speed_pct: 'hastePct',
  bonus_attack_range: 'range',
  bonus_lifesteal: 'lifesteal',
  bonus_cast_range: 'castRange',
  bonus_spell_amp: 'spell',
  cooldown_reduction: 'cooldown',
  bonus_spell_lifesteal: 'spellLifesteal',
};
const lives = ['starting_life', 'max_life_starting_life'];

/** An item that went into another one is no longer carried. */
export function carried(bought: readonly string[]) {
  const known = bought.filter((key) => items[key]);
  return known.filter(
    (key) =>
      !known.some((other) => {
        const parts = item(other).parts.map((part) => part.key);
        const pieces = item(key).parts.map((part) => part.key);
        return (
          other !== key && (parts.includes(key) || (pieces.length > 0 && pieces.every((one) => parts.includes(one))))
        );
      }),
  );
}

/** How much of the hits an armor stops, from 0 to 1. */
export const stoppedBy = (armor: number) => (0.06 * armor) / (1 + 0.06 * Math.abs(armor));
/** Parts of a whole that each take their share of what is left. */
const together = (percents: number[]) => 100 * (1 - percents.reduce((left, one) => left * (1 - one / 100), 1));

export const finalBoss = stages.flatMap(({ kind, arenas }) =>
  kind === 'final' ? arenas.flatMap(({ boss }) => boss ?? []) : [],
)[0];

export function sumsOf(run: Run) {
  const { stats } = heroOf(run.hero);
  const steps = openSteps(run.points);
  const sources: Gives[] = [
    ...steps.flatMap(({ type, value }) => (upgrades[type] ? [{ [upgrades[type]]: value }] : [])),
    ...carried(run.bought[run.hero] ?? []).map((key) => item(key).gives),
    ...souvenirs
      .filter(({ key }) => run.souvenirs.includes(key))
      .flatMap(({ key, adds, grows }) => [
        adds ?? {},
        Object.fromEntries(Object.entries(grows ?? {}).map(([stat, value]) => [stat, value * (run.grown[key] ?? 0)])),
      ]),
  ];
  const listOf = (stat: Stat) => sources.flatMap((one) => one[stat] ?? []);
  const sum = (stat: Stat) => listOf(stat).reduce((all, one) => all + one, 0);
  const stepsSum = (...types: string[]) =>
    steps.reduce((all, { type, value }) => (types.includes(type) ? all + value : all), 0);

  const attribute = (key: 'str' | 'agi' | 'int') =>
    stats[key][0] +
    stats[key][1] * (run.heroLevel - 1) +
    sum(key) +
    sum('all') +
    // A hero of all three attributes gets a third to each. On boots they choose one; here that is strength.
    (stats.main === key ? sum('main') + sum('chosen') : 0) +
    (stats.main === 'all' ? sum('main') / 3 + (key === 'str' ? sum('chosen') : 0) : 0);
  const str = attribute('str');
  const agi = attribute('agi');
  const int = attribute('int');

  const health = stats.health + str * perStr + sum('health') + stepsSum('max_health_per_level') * run.heroLevel;
  const mana = stats.mana + int * perInt + sum('mana') + stepsSum('max_mana_per_level') * run.heroLevel;
  const armor = stats.armor + agi / agiPerArmor + sum('armor');
  const magic = together([stats.magic + int * magicPerInt, ...listOf('magic')]);
  const evasion = together(listOf('evasion'));
  const fromMain = stats.main === 'all' ? (str + agi + int) * perAny : { str, agi, int }[stats.main];
  const damage = stats.damage + fromMain + sum('damage');
  const speedOfHits = Math.min(
    haste.most,
    Math.max(haste.least, (stats.haste + agi + sum('haste')) * (1 + sum('hastePct') / 100)),
  );
  const hits = speedOfHits / 100 / stats.rate;
  // Boots do not add up: only the best pair counts.
  const boots = listOf('speed').filter((one) => one >= 50);
  const steady = listOf('speed').filter((one) => one < 50);
  const speed = Math.min(
    fastest,
    (stats.speed + Math.max(0, ...boots) + steady.reduce((all, one) => all + one, 0)) * (1 + sum('speedPct') / 100),
  );
  const stopped = stoppedBy(armor);
  return {
    str,
    agi,
    int,
    health,
    mana,
    armor,
    /** What part of attack damage armor stops, in percent. */
    stopped: stopped * 100,
    magic,
    evasion,
    /** How much attack damage it takes to kill the hero, and how much magic damage. */
    againstHits: health / (1 - stopped) / (1 - evasion / 100),
    againstSpells: health / (1 - magic / 100),
    damage,
    haste: speedOfHits,
    hits,
    perSecond: damage * hits,
    /** The same against the last boss, without what skills add. */
    onBoss: damage * hits * (1 - stoppedBy(finalBoss?.armor ?? 0)),
    // A melee hero gets half of the range.
    range: stats.range + sum('range') * (stats.melee ? 0.5 : 1),
    speed,
    spell: sum('spell'),
    cooldown: together(listOf('cooldown')),
    castRange: sum('castRange'),
    lifesteal: sum('lifesteal'),
    spellLifesteal: sum('spellLifesteal'),
    gold: stepsSum('bonus_starting_gold'),
    lives: rules.respawns + stepsSum(...lives),
  };
}
export type Sums = ReturnType<typeof sumsOf>;

type Line = [key: keyof Sums, label: TextKey, unit?: '%'];
/** The numbers in the order they are shown. */
export const groups: { label: TextKey; lines: Line[] }[] = [
  {
    label: 'De_SumLive',
    lines: [
      ['health', 'De_SumHealth'],
      ['armor', 'De_SumArmor'],
      ['stopped', 'De_SumStopped', '%'],
      ['magic', 'De_SumMagic', '%'],
      ['evasion', 'De_SumEvasion', '%'],
      ['againstHits', 'De_SumAgainstHits'],
      ['againstSpells', 'De_SumAgainstSpells'],
    ],
  },
  {
    label: 'De_SumHit',
    lines: [
      ['damage', 'De_SumDamage'],
      ['haste', 'De_SumHaste'],
      ['hits', 'De_SumHits'],
      ['perSecond', 'De_SumPerSecond'],
      ['onBoss', 'De_SumOnBoss'],
      ['range', 'De_SumRange'],
      ['lifesteal', 'De_SumLifesteal', '%'],
    ],
  },
  {
    label: 'De_SumCast',
    lines: [
      ['mana', 'De_SumMana'],
      ['spell', 'De_SumSpell', '%'],
      ['cooldown', 'De_SumCooldown', '%'],
      ['castRange', 'De_SumCastRange'],
      ['spellLifesteal', 'De_SumSpellLifesteal', '%'],
    ],
  },
  {
    label: 'De_SumRest',
    lines: [
      ['str', 'De_SumStr'],
      ['agi', 'De_SumAgi'],
      ['int', 'De_SumInt'],
      ['speed', 'De_SumSpeed'],
      ['lives', 'De_SumLives'],
      ['gold', 'De_SumGold'],
    ],
  },
];
const exact: (keyof Sums)[] = ['hits', 'armor'];
export const rounded = (key: keyof Sums, value: number) =>
  exact.includes(key) ? Math.round(value * 10) / 10 : Math.round(value);
