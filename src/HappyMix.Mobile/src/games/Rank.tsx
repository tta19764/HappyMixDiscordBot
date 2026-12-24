import { Image, type ImageSource } from 'expo-image';
import { View } from 'react-native';
import { type Ranks, rankParts } from '@/components/rankName';
import { Txt } from '../ui';

const pictures: Record<string, ImageSource> = {
  'dota-1': require('../../../HappyMix.Web/src/assets/games/dota-1.webp'),
  'dota-2': require('../../../HappyMix.Web/src/assets/games/dota-2.webp'),
  'dota-3': require('../../../HappyMix.Web/src/assets/games/dota-3.webp'),
  'dota-4': require('../../../HappyMix.Web/src/assets/games/dota-4.webp'),
  'dota-5': require('../../../HappyMix.Web/src/assets/games/dota-5.webp'),
  'dota-6': require('../../../HappyMix.Web/src/assets/games/dota-6.webp'),
  'dota-7': require('../../../HappyMix.Web/src/assets/games/dota-7.webp'),
  'dota-8': require('../../../HappyMix.Web/src/assets/games/dota-8.webp'),
  'faceit-1': require('../../../HappyMix.Web/src/assets/games/faceit-1.svg'),
  'faceit-10': require('../../../HappyMix.Web/src/assets/games/faceit-10.svg'),
  'faceit-2': require('../../../HappyMix.Web/src/assets/games/faceit-2.svg'),
  'faceit-3': require('../../../HappyMix.Web/src/assets/games/faceit-3.svg'),
  'faceit-4': require('../../../HappyMix.Web/src/assets/games/faceit-4.svg'),
  'faceit-5': require('../../../HappyMix.Web/src/assets/games/faceit-5.svg'),
  'faceit-6': require('../../../HappyMix.Web/src/assets/games/faceit-6.svg'),
  'faceit-7': require('../../../HappyMix.Web/src/assets/games/faceit-7.svg'),
  'faceit-8': require('../../../HappyMix.Web/src/assets/games/faceit-8.svg'),
  'faceit-9': require('../../../HappyMix.Web/src/assets/games/faceit-9.svg'),
  'lol-bronze': require('../../../HappyMix.Web/src/assets/games/lol-bronze.svg'),
  'lol-challenger': require('../../../HappyMix.Web/src/assets/games/lol-challenger.svg'),
  'lol-diamond': require('../../../HappyMix.Web/src/assets/games/lol-diamond.svg'),
  'lol-emerald': require('../../../HappyMix.Web/src/assets/games/lol-emerald.svg'),
  'lol-gold': require('../../../HappyMix.Web/src/assets/games/lol-gold.svg'),
  'lol-grandmaster': require('../../../HappyMix.Web/src/assets/games/lol-grandmaster.svg'),
  'lol-iron': require('../../../HappyMix.Web/src/assets/games/lol-iron.svg'),
  'lol-master': require('../../../HappyMix.Web/src/assets/games/lol-master.svg'),
  'lol-platinum': require('../../../HappyMix.Web/src/assets/games/lol-platinum.svg'),
  'lol-silver': require('../../../HappyMix.Web/src/assets/games/lol-silver.svg'),
  'star-1': require('../../../HappyMix.Web/src/assets/games/star-1.webp'),
  'star-2': require('../../../HappyMix.Web/src/assets/games/star-2.webp'),
  'star-3': require('../../../HappyMix.Web/src/assets/games/star-3.webp'),
  'star-4': require('../../../HappyMix.Web/src/assets/games/star-4.webp'),
  'star-5': require('../../../HappyMix.Web/src/assets/games/star-5.webp'),
};

/** The rank as the game draws it, or nothing while unranked. The text next to it names the rank. */
export function RankPicture({ game, ranks, size }: { game: string; ranks: Ranks; size: number }) {
  const parts = rankParts(game, ranks).flatMap((name) => pictures[name] ?? []);
  if (parts.length === 0) return null;
  return (
    <View style={{ width: size, height: size }}>
      {parts.map((source, index) => (
        <Image
          // biome-ignore lint/suspicious/noArrayIndexKey: the medal and then its stars, always in this order.
          key={index}
          source={source}
          contentFit="contain"
          accessible={false}
          style={{ position: 'absolute', width: size, height: size }}
        />
      ))}
    </View>
  );
}

/** Riot asks for these exact words where its pictures are shown, so they are not translated. */
export const RiotNotice = () => (
  <Txt size="caption" tone="subtle">
    HappyMix isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially
    involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or
    registered trademarks of Riot Games, Inc.
  </Txt>
);
