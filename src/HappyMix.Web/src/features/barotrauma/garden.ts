import type { WikiBand, WikiPlant } from '@/api/generated';

/** Which plants grow where: the box, its water and the light around it. */
export const waterings = ['can', 'hydroponic', 'flooded'] as const;
export const boxes = ['small', 'large'] as const;
export const lights = ['dark', 'lamp', 'lamps', 'grow'] as const;
export interface Place {
  water: (typeof waterings)[number];
  /** The hydroponic one is always large. */
  box: (typeof boxes)[number];
  light: (typeof lights)[number];
}
export const firstPlace: Place = { water: 'can', box: 'small', light: 'lamp' };

/** The game's own numbers: what a lamp, two of them and a grow light give close by. */
const brightness: Record<Place['light'], number> = { dark: 0, lamp: 10, lamps: 20, grow: 100 };
/** What the hydroponic box pours in a second, in percent. */
const pours = 1;
/** Nobody waters a plant every few seconds. */
const patience = 1;
/** Rarer than this, in minutes, watering is no trouble. */
const often = 10;

export type Lack = 'box' | 'dry' | 'wet' | 'dark' | 'bright';

/** Why a plant does not grow there; nothing when it does. */
export function lacksOf(plant: WikiPlant, { water, box, light }: Place): Lack[] {
  const { large, drinks, waterLasts } = plant;
  const full = plant.water.to ?? 100;
  const shines = brightness[light];
  const lacks: Lack[] = [];
  if (large && box === 'small' && water !== 'hydroponic') lacks.push('box');
  if (water === 'can' ? waterLasts < patience : water === 'hydroponic' && drinks > pours) lacks.push('dry');
  // The sea fills the box to the brim.
  if (water === 'flooded' && full < 100) lacks.push('wet');
  if (shines < plant.light.from) lacks.push('dark');
  if (plant.light.to !== null && shines > plant.light.to) lacks.push('bright');
  return lacks;
}

/** In how many minutes it wants water again, when that is a trouble. */
export const waterEvery = ({ waterLasts }: WikiPlant, { water }: Place) =>
  water === 'can' && waterLasts < often ? Math.max(1, Math.floor(waterLasts)) : null;

/** Those that grow there, the richest first, and the others, those with the fewest lacks first. */
export function sorted(plants: readonly WikiPlant[], place: Place) {
  const all = plants.map((plant) => ({ plant, lacks: lacksOf(plant, place) }));
  return {
    fit: all
      .filter(({ lacks }) => lacks.length === 0)
      .map(({ plant }) => plant)
      .sort((one, other) => other.perHour - one.perHour || one.full - other.full),
    others: all.filter(({ lacks }) => lacks.length > 0).sort((one, other) => one.lacks.length - other.lacks.length),
  };
}

/** The limits as a strip from 0 to 100. */
export const stripOf = ({ from, to }: WikiBand) => ({ start: from, width: (to ?? 100) - from });

/** "10–90%", "from 3", "up to 15" or "any". */
export const bandText = (
  { from, to }: WikiBand,
  unit: string,
  t: (key: 'Baro_WGd_Any' | 'Baro_WGd_From' | 'Baro_WGd_To', ...values: number[]) => string,
) =>
  to === null
    ? from === 0
      ? t('Baro_WGd_Any')
      : t('Baro_WGd_From', from)
    : from === 0
      ? t('Baro_WGd_To', to)
      : `${from}–${to}${unit}`;
