import { cn } from '@/lib/cn';
import { GameIcon } from './GameRank';
import { Icon } from './Icon';
import { brandOf, mapOf, roleOf } from './pictured';

const files = import.meta.glob<string>('../assets/{brands,lanes,maps}/*.{svg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** A one-colour picture in the colour of the text around it. */
function Mask({ file, className }: { file: string; className?: string }) {
  const mask = `url("${files[`../assets/${file}`]}") center / contain no-repeat`;
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-5 shrink-0 bg-current', className)}
      style={{ mask, WebkitMask: mask }}
    />
  );
}

/** The logo of a service, by its name or an address there; nothing for others. */
export function BrandIcon({ of, className }: { of: string; className?: string }) {
  const brand = brandOf(of);
  return brand && <Mask file={`brands/${brand}.svg`} className={className} />;
}

/** The badge of a CS2 map, as in the game; nothing for a map without one. */
export function MapBadge({ name, className }: { name: string | null | undefined; className?: string }) {
  const map = mapOf(name);
  return (
    map && (
      <img
        src={files[`../assets/maps/${map}.webp`]}
        alt=""
        loading="lazy"
        className={cn('size-8 shrink-0 object-contain', className)}
      />
    )
  );
}

/** A position in Dota 2 or a lane in League of Legends, as the game draws it. */
export function RoleIcon({ role, className }: { role: string | null; className?: string }) {
  const picture = roleOf(role);
  if (!picture) return null;
  return picture.startsWith('pos') ? (
    <Icon name={picture as 'pos1'} className={className} />
  ) : (
    <Mask file={`lanes/${picture}.svg`} className={className} />
  );
}

/** A game's name after its icon. Riot doesn't let others use the logo of League of Legends. */
export function GameName({ game, name }: { game: string; name: string }) {
  const icon = game === 'cs2' ? 'cs2' : game.startsWith('dota') ? 'dota' : undefined;
  return (
    <>
      {icon && <GameIcon game={icon} className="size-4" />}
      {name}
    </>
  );
}
