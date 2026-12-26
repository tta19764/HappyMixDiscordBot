import type { HomeYours } from '@/api/generated';
import { GameIcon, RankPicture, rankPictures } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { availableItems, tileOf, type YoursItem } from './words';

const itemIcons: Record<YoursItem, IconName> = {
  coins: 'coin',
  items: 'backpack',
  dota: 'trophy',
  cs2: 'shield',
  lol: 'stats',
};

export const ItemIcon = ({ item, className }: { item: YoursItem; className?: string }) =>
  item === 'dota' || item === 'cs2' ? (
    <GameIcon game={item} className={className} />
  ) : (
    <Icon name={itemIcons[item]} className={cn('size-4.5', className)} />
  );

const nothing: ReadonlySet<string> = new Set();

export function YoursStrip({
  data,
  hidden = nothing,
  label = 'Block_yours',
  still,
}: {
  data: HomeYours;
  hidden?: ReadonlySet<string>;
  label?: TextKey;
  /** Without links, for guests. */
  still?: boolean;
}) {
  const t = useText();
  const { server, format } = useServer();
  const tiles = availableItems(data).filter((item) => !hidden.has(`yours:${item}`));
  return (
    <section aria-label={t(label)}>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] md:gap-4">
        {tiles.map((item, index) => {
          const tile = tileOf(t, format, data, item);
          if (!tile) return null;
          const pictures = rankPictures(item, data);
          // An odd last tile fills its row on a phone.
          const wide = tiles.length % 2 === 1 && index === tiles.length - 1;
          const Tile = still ? 'div' : 'a';
          return (
            <li key={item} className={cn('flex', wide && 'max-md:col-span-2')}>
              <Card className={cn('flex w-full', !still && 'transition-colors duration-120 hover:border-border-hover')}>
                <Tile
                  {...(!still && { href: `/app/servers/${server.id}/${tile.page}` })}
                  className="icon-host min-w-0 flex-1 rounded-card px-4 py-3.5"
                >
                  {pictures.length > 0 && (
                    // Beside the name on a phone, beside the name and the rank where there is room.
                    <RankPicture pictures={pictures} className="float-right -mt-1 ml-2 size-8 md:mt-0 md:size-13" />
                  )}
                  <span className="flex min-h-4.5 items-center gap-2 text-caption text-text-muted">
                    {/* League has no icon of its own, so its crest stands alone. */}
                    {(item !== 'lol' || pictures.length === 0) && <ItemIcon item={item} />}
                    <span className="truncate">{t(`Item_${item}` as TextKey)}</span>
                  </span>
                  <span
                    className={cn(
                      'mt-1.5 block truncate',
                      item === 'coins' || item === 'items' ? 'font-mono text-2xl/7.5' : 'text-xl/7.5 font-semibold',
                    )}
                  >
                    {tile.value}
                  </span>
                  <span
                    className={cn(
                      'mt-0.5 block text-caption text-text-subtle',
                      tile.trend && (tile.trend > 0 ? 'text-mint' : 'text-danger'),
                    )}
                  >
                    {tile.note}
                  </span>
                </Tile>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
