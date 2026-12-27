import type { GroupStatsCard, StatCardState, StatNumber, StatsGame } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';

type Text = (key: TextKey, ...values: (string | number)[]) => string;
interface Numbers {
  number: (value: number, digits?: number) => string;
  percent: (value: number) => string;
}

export const gameNames: Record<StatsGame, string> = {
  dota2: 'Dota 2',
  cs2: 'Counter-Strike 2',
  lol: 'League of Legends',
};

/** Why someone has no numbers. */
export const states: Record<Exclude<StatCardState, 'ready' | 'notShared'>, TextKey> = {
  noAccount: 'Stat_NoAccount',
  private: 'Stat_Private',
  waiting: 'Stat_WaitingState',
  failed: 'Stat_Failed',
  turnedOff: 'Stat_TurnedOff',
  noMatches: 'Season_None',
};

/** The kinds of a match. */
export const matchKinds: Record<string, TextKey> = {
  ranked: 'Stat_Ranked',
  normal: 'Stat_Normal',
  turbo: 'Stat_Turbo',
  aram: 'Stat_Aram',
  arena: 'Stat_Arena',
};

export const numberNames: Record<StatNumber, TextKey> = {
  kda: 'Stat_kda',
  killDeath: 'Stat_killDeath',
  damagePerRound: 'Stat_damagePerRound',
  headshots: 'Stat_headshots',
  mvps: 'Stat_mvps',
  goldPerMinute: 'Stat_goldPerMinute',
  xpPerMinute: 'Stat_xpPerMinute',
  netWorth: 'Stat_netWorth',
  lastHits: 'Stat_lastHits',
  denies: 'Stat_denies',
  heroDamage: 'Stat_heroDamage',
  creepsPerMinute: 'Stat_creepsPerMinute',
  creeps: 'Stat_creeps',
  gold: 'Stat_gold',
  damage: 'Stat_damage',
};

/** How a number is written. */
export function numberText(format: Numbers, kind: StatNumber, value: number) {
  if (kind === 'headshots') return format.percent(value);
  if (kind === 'kda' || kind === 'creepsPerMinute' || kind === 'damagePerRound') return format.number(value, 1);
  if (kind === 'killDeath') return format.number(value, 2);
  return value >= 10_000 ? `${format.number(value / 1000, 1)}k` : format.number(Math.round(value));
}

export const rate = (won: number, games: number) => (games === 0 ? 0 : (won / games) * 100);

const tiers = 'IRON BRONZE SILVER GOLD PLATINUM EMERALD DIAMOND MASTER GRANDMASTER CHALLENGER'.split(' ');

/** Someone's rank in any of the games: its name (empty when it isn't known), a note, and its order, higher for better. */
export function rankOf(t: Text, format: Numbers, game: StatsGame, { dota, cs2, lol, allTime }: GroupStatsCard) {
  const name =
    game === 'dota2'
      ? dota?.medal
        ? `${t(`Dota_Medal_${dota.medal}` as TextKey)} ${dota.place ? `#${format.number(dota.place)}` : dota.medal < 8 ? dota.stars : ''}`
        : null
      : game === 'cs2'
        ? cs2?.level && t('Yours_FaceitLevel', cs2.level)
        : lol?.tier && [t(`Lol_${lol.tier}` as TextKey), lol.division].filter(Boolean).join(' ');
  const note =
    game === 'cs2'
      ? cs2?.elo && t('Yours_Elo', format.number(cs2.elo))
      : game === 'lol' && lol?.tier && t('Yours_Points', lol.points);
  const order =
    game === 'dota2'
      ? (dota?.medal ?? 0) * 10 + (dota?.stars ?? 0)
      : game === 'cs2'
        ? (cs2?.elo ?? 0)
        : tiers.indexOf(lol?.tier ?? '') * 1000 +
          'IV III II I'.split(' ').indexOf(lol?.division ?? '') * 100 +
          (lol?.points ?? 0);
  // In an older season the level may just not be known.
  return { name: name || (game === 'cs2' && !allTime ? '' : t('Yours_Unranked')), note: note || null, order };
}

const lanes = ['safe', 'mid', 'off', 'jungle', 'roam', 'top', 'middle', 'bottom', 'utility'];

/** Services write roles as MIDDLE, safe, or 4 for a position in Dota 2. */
export const roleName = (t: Text, role: string) => {
  if (/^[1-5]$/.test(role)) return t(`Meta_Pos_${role}` as TextKey);
  if (lanes.includes(role.toLowerCase())) return t(`Lane_${role.toLowerCase()}` as TextKey);
  const words = role.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
