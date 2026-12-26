import type { MemberCard, MemberCardChoices, MemberCardPlace } from '@/api/generated';
import { colorOf } from '@/components/colorOf';
import type { IconName } from '@/components/icons';
import type { Laid } from './layout';

export interface Background {
  src: string;
  place?: MemberCardPlace | null;
}

/** What a background is made of; the list of members has it too. */
export type Backed = Pick<MemberCard, 'userId' | 'color' | 'color2' | 'pictureAt' | 'banner' | 'scene'> & Laid;

export const parts = ['free', 'game', 'voice', 'stats', 'roles', 'titles', 'groups'] as const;
export type CardPart = (typeof parts)[number];
export const partIcons: Record<CardPart, IconName> = {
  free: 'availability',
  game: 'games',
  voice: 'voice',
  stats: 'stats',
  roles: 'shield',
  titles: 'trophy',
  groups: 'groups',
};

export const cardColors = ['sky', 'mint', 'amber', 'coral', 'pink', 'violet'] as const;

/** One of the named colors, one like #a1b2c3, or the one everybody gets by their id. */
export const colorValue = (color: string | null | undefined, id: string) =>
  color?.startsWith('#') ? color : `var(--hm-${color ? `c-${color}` : colorOf(id)?.slice(3)})`;

/** The color behind a profile, or two that blend. */
export const cardFill = ({ userId, color, color2 }: Pick<Backed, 'userId' | 'color' | 'color2'>) => {
  const first = colorValue(color, userId);
  return color2 ? `linear-gradient(120deg, ${first} 15%, ${colorValue(color2, userId)} 85%)` : first;
};

/** Someone who chose nothing. */
export const plain: MemberCardChoices = {
  hidden: [],
  about: null,
  color: null,
  color2: null,
  full: false,
  discordBanner: false,
  place: null,
  scene: null,
  layout: null,
  wide: null,
};

export const maxAbout = 120;

/** The address of a background that the server's administrators added. */
export const sceneSrc = (server: string, id: string) => `/api/v1/servers/${server}/backgrounds/${id}/picture`;

/** The server background they chose, their Discord banner or a picture of their own. */
export const cardPicture = (server: string, card: Backed): Background | null => {
  if (card.scene) return { src: sceneSrc(server, card.scene) };
  if (card.banner) return { src: card.banner };
  if (!card.pictureAt) return null;
  const at = Math.floor(Date.parse(card.pictureAt) / 1000);
  return { src: `/api/v1/servers/${server}/members/${card.userId}/card/picture?v=${at}`, place: card.place };
};

/** Someone's profile, or one's own. */
export const profileHref = (server: string, member?: string) =>
  `/app/servers/${server}/${member ? `people/${member}` : 'me'}`;

/** Whether there is anything to show in a part. */
export const has = (card: MemberCard, part: CardPart) => {
  switch (part) {
    case 'stats':
      return !!(card.dota || card.cs2 || card.lol);
    case 'roles':
    case 'titles':
    case 'groups':
      return card[part].length > 0;
    default:
      return card[part] !== null;
  }
};

/** The card as others see it with these choices. The server leaves the hidden parts in one's own card only. */
export function asSeen(card: MemberCard, choices: MemberCardChoices): MemberCard {
  const { hidden, about, color, color2 = null, full = false, discordBanner, place = null, scene = null } = choices;
  const { layout = null, wide = null } = choices;
  const off = (part: CardPart) => hidden.includes(part);
  return {
    ...card,
    about,
    color,
    color2,
    full,
    place,
    layout,
    wide,
    scene,
    banner: discordBanner ? (card.rules?.discordBanner ?? null) : null,
    free: off('free') ? null : card.free,
    game: off('game') ? null : card.game,
    voice: off('voice') ? null : card.voice,
    roles: off('roles') ? [] : card.roles,
    titles: off('titles') ? [] : card.titles,
    groups: off('groups') ? [] : card.groups,
    ...(off('stats') && { dota: null, cs2: null, lol: null }),
  };
}
