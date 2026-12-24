import { Image } from 'expo-image';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { type DimensionValue, View } from 'react-native';
import { useServer } from './server';
import { useColors } from './theme';
import { Icon, useSource } from './ui';

export const visit = (url: string) => void openBrowserAsync(url);

/** A game's wide picture from Steam. New games keep theirs elsewhere, which the server knows. */
export function GamePicture({
  url,
  appId,
  width,
  faded,
}: {
  url?: string | null;
  appId?: string | null;
  width: DimensionValue;
  faded?: boolean;
}) {
  const colors = useColors();
  const { server } = useServer();
  const sources = [url, appId && `/api/v1/servers/${server.id}/game-pictures/${appId}`].filter(Boolean) as string[];
  const [failed, setFailed] = useState(0);
  const source = useSource(sources[failed]);
  return (
    <View
      style={{
        width,
        aspectRatio: 460 / 215,
        borderRadius: 6,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface2,
        opacity: faded ? 0.5 : 1,
      }}
    >
      {source ? (
        <Image
          source={source}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          accessible={false}
          onError={() => setFailed(failed + 1)}
        />
      ) : (
        <Icon name="games" color={colors.subtle} />
      )}
    </View>
  );
}

/** An item of Steam, fitted whole; the line is its rarity. */
export function ItemPicture({
  item,
  width = 64,
  height = 50,
}: {
  item: { imageUrl: string | null; color?: string | null };
  width?: DimensionValue;
  height?: number;
}) {
  const colors = useColors();
  return (
    <View
      style={{
        width,
        height,
        borderRadius: 6,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface2,
        borderBottomWidth: item.color ? 3 : 0,
        borderColor: item.color ? `#${item.color}` : undefined,
      }}
    >
      {item.imageUrl ? (
        <Image
          source={{ uri: item.imageUrl }}
          style={{ width: '90%', height: '90%' }}
          contentFit="contain"
          accessible={false}
        />
      ) : (
        <Icon name="backpack" color={colors.subtle} />
      )}
    </View>
  );
}
