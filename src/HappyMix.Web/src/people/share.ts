import type { MemberCard } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';

/** What a shared profile can show, besides the background, the name and the words about oneself. */
export const shareParts = ['roles', 'titles', 'stats', 'places'] as const;
export type SharePart = (typeof shareParts)[number];
export const sharePartNames: Record<SharePart, TextKey> = {
  roles: 'Card_roles',
  titles: 'Card_titles',
  stats: 'Card_stats',
  places: 'Share_Places',
};

/** One's own card as guests get it: without what is happening now, the hidden parts and those left out of the link. */
export function asShared(card: MemberCard, parts: readonly string[]): MemberCard {
  const shows = (part: SharePart) => parts.includes(part) && !(part !== 'places' && card.mine?.hidden.includes(part));
  return {
    ...card,
    free: null,
    game: null,
    voice: null,
    groups: [],
    mine: null,
    rules: null,
    ...(!shows('roles') && { administrator: false, tier: 'member', roles: [] }),
    ...(!shows('titles') && { titles: [] }),
    ...(!shows('stats') && { dota: null, cs2: null, lol: null }),
  };
}
