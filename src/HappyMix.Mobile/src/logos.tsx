import { Image, type ImageSource } from 'expo-image';
import type { ReactElement } from 'react';
import { type Brand, brandOf, type MapName, mapOf, type RolePicture, roleOf } from '@/components/pictured';
import { GamePicture } from './pictures';
import { useColors } from './theme';

const brands: Record<Brand, ImageSource> = {
  discord: require('../../HappyMix.Web/src/assets/brands/discord.svg'),
  duolingo: require('../../HappyMix.Web/src/assets/brands/duolingo.svg'),
  faceit: require('../../HappyMix.Web/src/assets/brands/faceit.svg'),
  kick: require('../../HappyMix.Web/src/assets/brands/kick.svg'),
  snapchat: require('../../HappyMix.Web/src/assets/brands/snapchat.svg'),
  steam: require('../../HappyMix.Web/src/assets/brands/steam.svg'),
  tiktok: require('../../HappyMix.Web/src/assets/brands/tiktok.svg'),
  twitch: require('../../HappyMix.Web/src/assets/brands/twitch.svg'),
  youtube: require('../../HappyMix.Web/src/assets/brands/youtube.svg'),
};

const maps: Record<MapName, ImageSource> = {
  ancient: require('../../HappyMix.Web/src/assets/maps/ancient.webp'),
  anubis: require('../../HappyMix.Web/src/assets/maps/anubis.webp'),
  cache: require('../../HappyMix.Web/src/assets/maps/cache.webp'),
  dust2: require('../../HappyMix.Web/src/assets/maps/dust2.webp'),
  inferno: require('../../HappyMix.Web/src/assets/maps/inferno.webp'),
  mirage: require('../../HappyMix.Web/src/assets/maps/mirage.webp'),
  nuke: require('../../HappyMix.Web/src/assets/maps/nuke.webp'),
  overpass: require('../../HappyMix.Web/src/assets/maps/overpass.webp'),
  train: require('../../HappyMix.Web/src/assets/maps/train.webp'),
  vertigo: require('../../HappyMix.Web/src/assets/maps/vertigo.webp'),
};

const roles: Record<RolePicture, ImageSource> = {
  pos1: require('../../HappyMix.Web/src/assets/roles/pos1.png'),
  pos2: require('../../HappyMix.Web/src/assets/roles/pos2.png'),
  pos3: require('../../HappyMix.Web/src/assets/roles/pos3.png'),
  pos4: require('../../HappyMix.Web/src/assets/roles/pos4.png'),
  pos5: require('../../HappyMix.Web/src/assets/roles/pos5.png'),
  top: require('../../HappyMix.Web/src/assets/lanes/top.svg'),
  jungle: require('../../HappyMix.Web/src/assets/lanes/jungle.svg'),
  middle: require('../../HappyMix.Web/src/assets/lanes/middle.svg'),
  bottom: require('../../HappyMix.Web/src/assets/lanes/bottom.svg'),
  utility: require('../../HappyMix.Web/src/assets/lanes/utility.svg'),
};

const games = {
  cs2: require('../../HappyMix.Web/src/assets/games/game-cs2.svg') as ImageSource,
  dota: require('../../HappyMix.Web/src/assets/games/game-dota.svg') as ImageSource,
};

interface Look {
  size?: number;
  color?: string;
}

/** A picture; with a colour, only its shape is drawn. */
function Drawn({ source, size = 20, color }: Look & { source: ImageSource }) {
  return (
    <Image
      source={source}
      tintColor={color}
      contentFit="contain"
      accessible={false}
      style={{ width: size, height: size }}
    />
  );
}

/** The logo of a service, by its name or an address there; undefined for others, so another icon can take its place. */
export function brandIcon(of: string, look: Look = {}): ReactElement | undefined {
  const brand = brandOf(of);
  return brand && <Shaped source={brands[brand]} {...look} />;
}

/** A game's own icon. Riot doesn't let others use the logo of League of Legends. */
export function gameIcon(game: string, look: Look = {}): ReactElement | undefined {
  if (game === 'cs2') return <Shaped source={games.cs2} {...look} />;
  return game.startsWith('dota') ? <Shaped source={games.dota} {...look} /> : undefined;
}

function Shaped({ color, ...rest }: Look & { source: ImageSource }) {
  const colors = useColors();
  return <Drawn {...rest} color={color ?? colors.text} />;
}

/** The badge of a CS2 map, as in the game; nothing for a map without one. */
export function MapBadge({ name, size = 32 }: { name: string | null | undefined; size?: number }) {
  const map = mapOf(name);
  return map ? <Drawn source={maps[map]} size={size} /> : null;
}

/** A position in Dota 2 or a lane in League of Legends, as the game draws it. */
export function RoleIcon({ role, size = 16 }: { role: string | null; size?: number }) {
  const colors = useColors();
  const picture = roleOf(role);
  return picture ? <Drawn source={roles[picture]} size={size} color={colors.subtle} /> : null;
}

/** A small picture of the game someone plays; nothing for a game without one. */
export const PlayedGame = ({ url, width = 64 }: { url: string | null | undefined; width?: number }) =>
  url ? <GamePicture url={url} width={width} /> : null;
