import type { HomeYours } from '@/api/generated';
import { cn } from '@/lib/cn';
import type { Format } from '@/lib/format';
import type { TextKey } from '@/lib/i18n';
import type { T } from '@/lib/useText';

type Ranks = Pick<HomeYours, 'dota' | 'cs2' | 'lol'>;

const files = import.meta.glob<string>('../assets/games/*.{svg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const picture = (name: string) => files[`../assets/games/${name}.svg`] ?? files[`../assets/games/${name}.webp`];

/** A game's own icon in the colour of the text around it. */
export function GameIcon({ game, className }: { game: 'dota' | 'cs2'; className?: string }) {
  const mask = `url("${picture(`game-${game}`)}") center / contain no-repeat`;
  return (
    <span
      aria-hidden="true"
      className={cn('size-4.5 shrink-0 bg-current', className)}
      style={{ mask, WebkitMask: mask }}
    />
  );
}

/** The pictures that make up someone's rank, bottom one first; none while unranked. */
export function rankPictures(game: string, { dota, cs2, lol }: Ranks): string[] {
  const names =
    game === 'dota' && dota?.medal
      ? // Immortal has no stars.
        [`dota-${dota.medal}`, dota.medal < 8 && dota.stars > 0 && `star-${dota.stars}`]
      : game === 'cs2' && cs2?.level
        ? [`faceit-${cs2.level}`]
        : game === 'lol' && lol?.tier
          ? [`lol-${lol.tier.toLowerCase()}`]
          : [];
  return names.flatMap((name) => (name && picture(name)) || []);
}

/** The rank in words: Legend 4, Level 7, Gold II. */
export function rankName(t: T, format: Format, game: keyof Ranks, { dota, cs2, lol }: Ranks): string {
  if (game === 'dota' && dota?.medal) {
    const stars = dota.stars > 0 && dota.medal !== 8 ? dota.stars : '';
    return `${t(`Dota_Medal_${dota.medal}` as TextKey)} ${dota.place ? `#${format.number(dota.place)}` : stars}`.trim();
  }
  if (game === 'cs2') return cs2?.level ? t('Yours_FaceitLevel', cs2.level) : t('Yours_FaceitNone');
  if (game === 'lol' && lol?.tier) return [t(`Lol_${lol.tier}` as TextKey), lol.division].filter(Boolean).join(' ');
  return t('Yours_Unranked');
}

/** Riot asks for these exact words where its pictures are shown, so they are not translated. */
export const RiotNotice = () => (
  <p lang="en" className="mt-10 text-caption text-text-subtle">
    HappyMix isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially
    involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or
    registered trademarks of Riot Games, Inc.
  </p>
);

/** The rank as the game draws it. The text next to it names the rank, so screen readers skip it. */
export function RankPicture({ pictures, className }: { pictures: string[]; className?: string }) {
  return (
    <span className={cn('relative block shrink-0', className)}>
      {pictures.map((source) => (
        <img key={source} src={source} alt="" className="absolute inset-0 size-full object-contain" />
      ))}
    </span>
  );
}
