import type {
  DotaLane,
  MapZone,
  MechanicKind,
  MetaHeroRow,
  MetaPatch,
  MetaRank,
  MetaSchedule,
  MetaSort,
  UtilityKind,
} from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';

export const metaRanks: Record<MetaRank, TextKey> = {
  all: 'Meta_Rank_All',
  heraldGuardian: 'Meta_Rank_HeraldGuardian',
  crusaderArchon: 'Meta_Rank_CrusaderArchon',
  legendAncient: 'Meta_Rank_LegendAncient',
  divineImmortal: 'Meta_Rank_DivineImmortal',
};
export const metaPatches: Record<MetaPatch, TextKey> = {
  current: 'Meta_Patch_Current',
  lastWeek: 'Meta_Patch_LastWeek',
};
export const metaSorts: Record<MetaSort, TextKey> = {
  score: 'Meta_Sort_Score',
  winRate: 'Meta_Sort_WinRate',
  pickRate: 'Meta_Sort_PickRate',
};
export const metaPositions: TextKey[] = [
  'Meta_Pos_0',
  'Meta_Pos_1',
  'Meta_Pos_2',
  'Meta_Pos_3',
  'Meta_Pos_4',
  'Meta_Pos_5',
];
export const positionIcons: (IconName | undefined)[] = [undefined, 'pos1', 'pos2', 'pos3', 'pos4', 'pos5'];
export const laneIcons: Record<DotaLane, IconName> = { safe: 'pos1', mid: 'pos2', off: 'pos3' };
export const lanes: Record<DotaLane, TextKey> = { safe: 'Meta_Lane_Safe', mid: 'Meta_Lane_Mid', off: 'Meta_Lane_Off' };
/** The least pick rates to choose from. */
export const pickRates = [0, 0.5, 1, 2, 3, 5];

export const metaOrders: Record<MetaSort, (hero: MetaHeroRow) => number> = {
  score: (hero) => hero.score ?? 0,
  winRate: (hero) => hero.winRate,
  pickRate: (hero) => hero.pickRate ?? 0,
};

export const metaSchedules: Record<MetaSchedule, [TextKey, TextKey]> = {
  off: ['Gf_PostOff', 'Gf_PostOffHelp'],
  daily: ['Meta_Schedule_Daily', 'Gf_PostDailyHelp'],
  everyTwoDays: ['Meta_Schedule_EveryTwoDays', 'Gf_PostTwoHelp'],
  weekly: ['Meta_Schedule_Weekly', 'Gf_PostWeeklyHelp'],
};

export const difficultyNames: Record<string, TextKey> = {
  amateur: 'Ph_Diff_amateur',
  intermediate: 'Ph_Diff_intermediate',
  professional: 'Ph_Diff_professional',
  nightmare: 'Ph_Diff_nightmare',
  insanity: 'Ph_Diff_insanity',
  custom: 'Ph_Diff_custom',
};

export const mapSizes: Record<string, TextKey> = { small: 'Ph_Small', medium: 'Ph_Medium', large: 'Ph_Large' };
export const cursedItems: Record<string, TextKey> = {
  mirror: 'Ph_Cursed_mirror',
  musicbox: 'Ph_Cursed_musicbox',
  ouija: 'Ph_Cursed_ouija',
  circle: 'Ph_Cursed_circle',
  tarot: 'Ph_Cursed_tarot',
  voodoo: 'Ph_Cursed_voodoo',
  monkeypaw: 'Ph_Cursed_monkeypaw',
};
const evidenceLooks: Record<string, { label: TextKey; icon: IconName; color: string }> = {
  emf: { label: 'Ph_Ev_emf', icon: 'emf', color: 'text-c-coral' },
  dots: { label: 'Ph_Ev_dots', icon: 'dots', color: 'text-c-mint' },
  uv: { label: 'Ph_Ev_uv', icon: 'uv', color: 'text-c-violet' },
  freezing: { label: 'Ph_Ev_freezing', icon: 'freezing', color: 'text-c-sky' },
  orb: { label: 'Ph_Ev_orb', icon: 'orb', color: 'text-c-slate' },
  writing: { label: 'Ph_Ev_writing', icon: 'writing', color: 'text-c-amber' },
  spiritbox: { label: 'Ph_Ev_spiritbox', icon: 'spiritbox', color: 'text-c-pink' },
};
const unknownEvidence = { label: 'Ph_Evidence', icon: 'ghost', color: 'text-text-muted' } as const;

export const evidenceLook = (id: string) => evidenceLooks[id] ?? unknownEvidence;

export const mechanicKinds: Record<MechanicKind, [TextKey, TextKey, 'good' | 'info' | 'warn' | 'plain']> = {
  guaranteed: ['Ph_Kind_guaranteed', 'Ph_Kind_guaranteed_Help', 'good'],
  conditional: ['Ph_Kind_conditional', 'Ph_Kind_conditional_Help', 'info'],
  random: ['Ph_Kind_random', 'Ph_Kind_random_Help', 'warn'],
  statistical: ['Ph_Kind_statistical', 'Ph_Kind_statistical_Help', 'plain'],
};

export const kindLooks: Record<UtilityKind, [TextKey, 'plain' | 'info' | 'warn' | 'good']> = {
  smoke: ['Ln_smoke', 'plain'],
  flash: ['Ln_flash', 'info'],
  molotov: ['Ln_molotov', 'warn'],
  grenade: ['Ln_HighExplosive', 'good'],
  decoy: ['Ln_decoy', 'plain'],
};
export const utilityKinds = Object.keys(kindLooks) as UtilityKind[];

/** The parts of a Counter-Strike map; one color in every theme, because the pictures are always dark. */
export const zoneLooks: Record<MapZone, [TextKey, string]> = {
  a: ['Ln_Zone_A', '#f2b64b'],
  mid: ['Ln_Zone_Mid', '#72ddb4'],
  b: ['Ln_Zone_B', '#afa2ff'],
  t: ['Ln_Zone_T', '#f0705a'],
  ct: ['Ln_Zone_CT', '#6cb8f2'],
};
