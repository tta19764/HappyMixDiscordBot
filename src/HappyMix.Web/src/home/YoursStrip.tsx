import type { HomeYours } from '@/api/generated';
import { GameIcon, RankPicture, rankPictures } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';

export const yoursItems = ['coins', 'items', 'dota', 'cs2', 'lol'] as const;
export type YoursItem = (typeof yoursItems)[number];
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

/** The tiles this person has: their games only, and no coins or items where those are off or not linked. */
export const availableItems = (yours: HomeYours) => yoursItems.filter((item) => yours[item] !== null);

/** Whether a League rank is on the page: Riot wants its notice there. */
export const showsRiotRank = (yours: HomeYours | undefined, hidden: ReadonlySet<string>) =>
  !!yours?.lol?.tier && !hidden.has('yours') && !hidden.has('yours:lol');

interface Tile {
  href: string;
  value: string;
  note: string;
  /** Up or down since before. */
  trend?: number;
}

export function YoursStrip({ data, hidden }: { data: HomeYours; hidden: ReadonlySet<string> }) {
  const t = useText();
  const { server, format } = useServer();
  const record = (wins: number, losses: number, key: TextKey) =>
    wins + losses === 0 ? t('Yours_NoGames') : t(key, format.number(wins), format.number(losses));

  const describe = (item: YoursItem): Tile | null => {
    const { coins, coinsToday, items, itemsChange, currency, dota, cs2, lol } = data;
    if (item === 'coins' && coins !== null)
      return {
        href: `/coins/${server.id}`,
        value: format.number(coins),
        note: coinsToday === 0 ? t('Yours_CoinsNone') : t('Yours_CoinsToday', format.signed(coinsToday)),
        trend: coinsToday,
      };
    if (item === 'items' && items !== null)
      return {
        href: `/inventory/${server.id}`,
        value: format.money(items, currency),
        note: itemsChange ? t('Yours_ItemsChange', format.money(itemsChange, currency, true)) : t('Yours_ItemsSame'),
        trend: itemsChange ?? 0,
      };
    if (item === 'dota' && dota) {
      const medal = dota.medal ? t(`Dota_Medal_${dota.medal}` as TextKey) : t('Yours_Unranked');
      return {
        href: `/game-features/${server.id}/dota-2`,
        value: [
          medal,
          dota.place ? `#${format.number(dota.place)}` : dota.stars > 0 && dota.medal !== 8 ? dota.stars : '',
        ]
          .join(' ')
          .trim(),
        note: record(dota.wins, dota.losses, 'Yours_Month'),
      };
    }
    if (item === 'cs2' && cs2)
      return {
        href: `/game-features/${server.id}/cs2`,
        value: cs2.level ? t('Yours_FaceitLevel', cs2.level) : t('Yours_FaceitNone'),
        note: [
          cs2.elo && t('Yours_Elo', format.number(cs2.elo)),
          cs2.winRate !== null && t('Yours_Winrate', format.percent(cs2.winRate)),
        ]
          .filter(Boolean)
          .join(', '),
      };
    if (item === 'lol' && lol)
      return {
        href: `/game-features/${server.id}/lol`,
        value: lol.tier
          ? [t(`Lol_${lol.tier}` as TextKey), lol.division].filter(Boolean).join(' ')
          : t('Yours_Unranked'),
        note: lol.tier
          ? `${t('Yours_Points', lol.points)}, ${record(lol.wins, lol.losses, 'Yours_Season')}`
          : 'League of Legends',
      };
    return null;
  };

  const tiles = availableItems(data).filter((item) => !hidden.has(`yours:${item}`));
  return (
    <section aria-label={t('Block_yours')}>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] md:gap-4">
        {tiles.map((item, index) => {
          const tile = describe(item);
          if (!tile) return null;
          const pictures = rankPictures(item, data);
          // An odd last tile fills its row on a phone.
          const wide = tiles.length % 2 === 1 && index === tiles.length - 1;
          return (
            <li key={item} className={cn('flex', wide && 'max-md:col-span-2')}>
              <Card className="flex w-full transition-colors duration-120 hover:border-border-hover">
                <a href={tile.href} className="icon-host min-w-0 flex-1 rounded-card px-4 py-3.5">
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
                </a>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
