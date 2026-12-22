import type { MemberCard, MemberCardChoices } from '@/api/generated';
import type { IconName } from '@/components/icons';

export const parts = ['free', 'game', 'voice', 'stats', 'titles', 'groups'] as const;
export type CardPart = (typeof parts)[number];
export const partIcons: Record<CardPart, IconName> = {
  free: 'availability',
  game: 'games',
  voice: 'voice',
  stats: 'stats',
  titles: 'trophy',
  groups: 'groups',
};

export const cardColors = ['sky', 'mint', 'amber', 'coral', 'pink', 'violet'] as const;
export const colorClass: Record<string, string> = {
  sky: 'bg-c-sky',
  mint: 'bg-c-mint',
  amber: 'bg-c-amber',
  coral: 'bg-c-coral',
  pink: 'bg-c-pink',
  violet: 'bg-c-violet',
};

export const maxAbout = 120;

export const cardPicture = (server: string, card: MemberCard) =>
  card.pictureAt &&
  `/api/v1/servers/${server}/members/${card.userId}/card/picture?v=${Math.floor(Date.parse(card.pictureAt) / 1000)}`;

/** Someone's profile, or one's own. */
export const profileHref = (server: string, member?: string) =>
  `/app/servers/${server}/${member ? `people/${member}` : 'me'}`;

/** Whether there is anything to show in a part. */
export const has = (card: MemberCard, part: CardPart) => {
  switch (part) {
    case 'stats':
      return !!(card.dota || card.cs2 || card.lol);
    case 'titles':
    case 'groups':
      return card[part].length > 0;
    default:
      return card[part] !== null;
  }
};

/** The card as others see it with these choices. The server leaves the hidden parts in one's own card only. */
export function asSeen(card: MemberCard, { hidden, about, color }: MemberCardChoices): MemberCard {
  const off = (part: CardPart) => hidden.includes(part);
  return {
    ...card,
    about,
    color,
    free: off('free') ? null : card.free,
    game: off('game') ? null : card.game,
    voice: off('voice') ? null : card.voice,
    titles: off('titles') ? [] : card.titles,
    groups: off('groups') ? [] : card.groups,
    ...(off('stats') && { dota: null, cs2: null, lol: null }),
  };
}
