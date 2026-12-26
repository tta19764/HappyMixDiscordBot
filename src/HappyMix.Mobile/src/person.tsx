import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { LeaderboardKind, MemberCard } from '@/api/generated';
import type { IconName } from '@/components/icons';
import { type Ranks, rankName, rankParts } from '@/components/rankName';
import { titleKeys } from '@/server/boards';
import type { Format } from './format';
import { RankPicture } from './games/Rank';
import { PlayedGame } from './logos';
import { useServer, useText } from './server';
import type { T, TextKey } from './text';
import { useColors } from './theme';
import { Badge, Facts, Icon, Txt } from './ui';

export const titleOf = (kind: LeaderboardKind, week: boolean) =>
  `Title_${titleKeys[kind]}_${week ? 'week' : 'all'}` as TextKey;

/** Points as people read them: hours, messages, or a share of matches won. */
export const scoreText = (t: T, format: Format, kind: LeaderboardKind, score: number, matches = 0) =>
  kind === 'messages'
    ? format.number(score)
    : kind === 'dotaWinrate'
      ? matches > 0
        ? t('Prof_Winrate', format.percent(score), matches)
        : format.percent(score)
      : format.seconds(score);

/** Administrator, Discord roles, regular, and the titles held now. */
export function Badges({
  card,
  roles = 6,
}: {
  card: Pick<MemberCard, 'administrator' | 'roles' | 'tier' | 'titles'>;
  roles?: number;
}) {
  const t = useText();
  // The role that makes someone an administrator says so already.
  const administrator = card.administrator && !card.roles.some((role) => role.administrator);
  if (!administrator && card.roles.length === 0 && card.tier === 'member' && card.titles.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {administrator && <Badge tone="info">{t('Card_Admin')}</Badge>}
      {card.roles.slice(0, roles).map((role) => (
        <Badge key={role.name}>{role.name}</Badge>
      ))}
      {card.roles.length > roles && <Badge>{`+${card.roles.length - roles}`}</Badge>}
      {card.tier !== 'member' && <Badge>{t(card.tier === 'regular' ? 'Card_Regular' : 'Card_Temporary')}</Badge>}
      {card.titles.map((title) => (
        <Badge key={`${title.kind}-${title.allTime}`} tone="warn">
          {`${t(titleOf(title.kind, !title.allTime))}${title.times > 1 ? ` ×${title.times}` : ''}`}
        </Badge>
      ))}
    </View>
  );
}

/** Free time, the game and the voice channel. */
export function NowLines({ card }: { card: Pick<MemberCard, 'game' | 'voice'> & Partial<Pick<MemberCard, 'free'>> }) {
  const t = useText();
  const { format } = useServer();
  const { free, game, voice } = card;
  const at = free?.at == null ? '' : format.minutes(Math.round(free.at * 60));
  const lines: [icon: IconName, good: boolean, text: string, picture?: ReactNode][] = [];
  if (free?.state === 'now')
    lines.push(['availability', true, `${t('Card_FreeNow')}, ${at ? t('Card_Until', at) : t('Card_RestOfDay')}`]);
  else if (free?.state === 'later')
    lines.push([
      'availability',
      false,
      `${t('Card_FreeLater')}, ${t(free.tomorrow ? 'Card_FromTomorrow' : 'Card_FromToday', at)}`,
    ]);
  else if (free) lines.push(['availability', false, t('Card_NotToday')]);
  if (game)
    lines.push([
      'games',
      true,
      `${t('Card_Playing', game.name)}, ${format.duration(game.since)}`,
      <PlayedGame key="game" url={game.imageUrl} />,
    ]);
  if (voice?.room) lines.push(['voice', true, t('Card_InVoice', voice.room)]);
  else if (voice?.last) {
    const ago = format.ago(voice.last);
    lines.push(['voice', false, t('Card_LastInVoice', ago.slice(0, 1).toLocaleLowerCase() + ago.slice(1))]);
  }
  return lines.map(([icon, good, text, picture]) => (
    <Line key={icon} icon={icon} good={good} text={text} picture={picture} />
  ));
}

function Line({ icon, good, text, picture }: { icon: IconName; good: boolean; text: string; picture?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Icon name={icon} size={18} color={good ? colors.mint : colors.subtle} />
      <Txt size="small" style={{ flex: 1 }}>
        {text}
      </Txt>
      {picture}
    </View>
  );
}

const games = { dota: 'Item_dota', cs2: 'Item_cs2', lol: 'Item_lol' } as const satisfies Record<keyof Ranks, TextKey>;

/** Ranks in games, for those who share them; with `placed`, without the games where there is no rank yet. */
export function RankFacts({ card, placed }: { card: Ranks; placed?: boolean }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Facts
      facts={(Object.keys(games) as (keyof Ranks)[]).map((game) => [
        t(games[game]),
        card[game] && (!placed || rankParts(game, card).length > 0) && rankName(t, format, game, card),
        <RankPicture key={game} game={game} ranks={card} size={30} />,
      ])}
    />
  );
}
