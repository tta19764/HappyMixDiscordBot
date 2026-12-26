import { useQuery } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';
import type { HomeYours } from '@/api/generated';
import type { IconName } from '@/components/icons';
import { availableItems, tileOf, type YoursItem } from '@/home/words';
import { RankPicture } from '../games/Rank';
import { gameIcon } from '../logos';
import { useOpen } from '../open';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { useColors } from '../theme';
import { Icon, Loaded, Txt } from '../ui';

const icons: Record<YoursItem, IconName> = {
  coins: 'coin',
  items: 'backpack',
  dota: 'trophy',
  cs2: 'shield',
  lol: 'stats',
};

/** One's coins, items and ranks. */
export function YoursBlock({ hidden }: { hidden: ReadonlySet<string> }) {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.yours)}>{(data) => <Tiles data={data} hidden={hidden} />}</Loaded>;
}

function Tiles({ data, hidden }: { data: HomeYours; hidden: ReadonlySet<string> }) {
  const t = useText();
  const colors = useColors();
  const { server, format } = useServer();
  const open = useOpen();
  const items = availableItems(data).filter((item) => !hidden.has(`yours:${item}`));
  if (items.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {items.map((item) => {
        const tile = tileOf(t, format, data, item);
        if (!tile) return null;
        return (
          <Pressable
            key={item}
            accessibilityRole="link"
            onPress={() => open(`/app/servers/${server.id}/${tile.page}`)}
            style={({ pressed }) => ({
              flexGrow: 1,
              flexBasis: '45%',
              padding: 14,
              gap: 4,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: pressed ? colors.surface2 : colors.surface,
            })}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
              {gameIcon(item, { size: 18 }) ?? <Icon name={icons[item]} size={18} />}
              <Txt size="caption" tone="muted" style={{ flex: 1 }}>
                {t(`Item_${item}` as TextKey)}
              </Txt>
              <RankPicture game={item} ranks={data} size={32} />
            </View>
            <Txt size="heading" lines={1}>
              {tile.value}
            </Txt>
            <Txt
              size="caption"
              style={{ color: tile.trend ? (tile.trend > 0 ? colors.mint : colors.danger) : colors.subtle }}
            >
              {tile.note}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
