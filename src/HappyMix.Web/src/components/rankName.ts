import type { HomeYours } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';

export type Ranks = Pick<HomeYours, 'dota' | 'cs2' | 'lol'>;
type Text = (key: TextKey, ...values: (string | number)[]) => string;

/** The rank in words: Legend 4, Level 7, Gold II. */
export function rankName(
  t: Text,
  format: { number: (value: number) => string },
  game: keyof Ranks,
  { dota, cs2, lol }: Ranks,
): string {
  if (game === 'dota' && dota?.medal) {
    const stars = dota.stars > 0 && dota.medal !== 8 ? dota.stars : '';
    return `${t(`Dota_Medal_${dota.medal}` as TextKey)} ${dota.place ? `#${format.number(dota.place)}` : stars}`.trim();
  }
  if (game === 'cs2') return cs2?.level ? t('Yours_FaceitLevel', cs2.level) : t('Yours_FaceitNone');
  if (game === 'lol' && lol?.tier) return [t(`Lol_${lol.tier}` as TextKey), lol.division].filter(Boolean).join(' ');
  return t('Yours_Unranked');
}

/** The names of the pictures that make up someone's rank, bottom one first; none while unranked. */
export function rankParts(game: string, { dota, cs2, lol }: Ranks): string[] {
  // Immortal has no stars.
  if (game === 'dota' && dota?.medal)
    return [`dota-${dota.medal}`, ...(dota.medal < 8 && dota.stars > 0 ? [`star-${dota.stars}`] : [])];
  if (game === 'cs2' && cs2?.level) return [`faceit-${cs2.level}`];
  return game === 'lol' && lol?.tier ? [`lol-${lol.tier.toLowerCase()}`] : [];
}
