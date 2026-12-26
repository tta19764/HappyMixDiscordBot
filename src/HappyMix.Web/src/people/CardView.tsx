import type { ReactNode } from 'react';
import type { MemberCard } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { GameIcon, RankPicture, rankPictures } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { rankName } from '@/components/rankName';
import { Badge } from '@/components/ui';
import { GamePicture } from '@/games/GamePicture';
import { GroupTile, groupHref } from '@/groups/tile';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { titleKeys } from '@/server/boards';
import { useServer } from '@/shell/ServerContext';
import { Backdrop, overPicture } from './Backdrop';
import type { Background } from './card';
import { has, parts } from './card';
import { RoleChips } from './RoleChips';

/** What the mini profile says about someone, without its buttons. A picture given here isn't saved yet. */
export function CardView({ card, still, picture }: { card: MemberCard; still?: boolean; picture?: Background | null }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const { name, avatarUrl } = person(card.userId);
  const ranks = (['dota', 'cs2', 'lol'] as const).filter((game) => card[game]);
  return (
    <>
      <Backdrop card={card} picture={picture} plain="h-14" tall="aspect-3/1" />
      <div className="px-4" style={overPicture(card)}>
        <Avatar
          id={card.userId}
          name={name}
          url={avatarUrl}
          className="relative -mt-8 size-16 text-heading ring-4 ring-surface"
        />
        <p className="mt-2 text-heading font-semibold wrap-anywhere">
          <PersonName id={card.userId} wrap />
        </p>
        {card.about && <p className="mt-0.5 text-small text-text-muted wrap-anywhere">{card.about}</p>}
        <Badges card={card} className="mt-2.5" />
        <NowLines card={card} className="mt-3 border-t border-border pt-3" />
        {ranks.length > 0 && (
          <ul className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] gap-2 border-t border-border pt-3">
            {ranks.map((item) => {
              const pictures = rankPictures(item, card);
              return (
                <li
                  key={item}
                  className="grid justify-items-center gap-1 rounded-control bg-surface-2 px-1.5 py-2 text-center text-caption"
                >
                  {pictures.length > 0 ? (
                    <RankPicture pictures={pictures} className="size-9" />
                  ) : (
                    <span className="grid size-9 place-items-center text-text-subtle">
                      {item === 'lol' ? <Icon name="stats" /> : <GameIcon game={item} />}
                    </span>
                  )}
                  <span className="text-text-subtle">{t(`Item_${item}` as TextKey)}</span>
                  <b className="font-semibold">{rankName(t, format, item, card)}</b>
                </li>
              );
            })}
          </ul>
        )}
        {card.groups.length > 0 && (
          <div className="mt-3 border-t border-border pt-3">
            <p className="mb-2 text-caption text-text-subtle">
              {t(card.userId === session.userId ? 'Card_MyGroups' : 'Card_Together')}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {card.groups.slice(0, 6).map((group) => {
                const inside = (
                  <>
                    <GroupTile server={server.id} group={group} className="size-5 text-[0.5rem]" />
                    <span className="truncate">{group.name}</span>
                  </>
                );
                const look =
                  'flex min-h-8 max-w-full items-center gap-2 rounded-control border border-border px-2 text-caption max-md:min-h-11';
                return (
                  <li key={group.id} className="min-w-0">
                    {still ? (
                      <span className={look}>{inside}</span>
                    ) : (
                      <AppLink
                        href={groupHref(server.id, group.id)}
                        className={cn(look, 'transition-colors duration-120 hover:border-border-hover hover:bg-hover')}
                      >
                        {inside}
                      </AppLink>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {!parts.some((part) => has(card, part)) && (
          <p className="mt-3 border-t border-border pt-3 text-small text-text-subtle">{t('Card_Quiet')}</p>
        )}
      </div>
    </>
  );
}

/** Administrator, the Discord roles that say something about them, regular, and the titles held now. */
export function Badges({
  card,
  roles = 6,
  className,
}: {
  card: Pick<MemberCard, 'administrator' | 'roles' | 'tier' | 'titles'>;
  /** How many roles fit here. */
  roles?: number;
  className?: string;
}) {
  const t = useText();
  // The role that makes someone an administrator says so already.
  const administrator = card.administrator && !card.roles.some((role) => role.administrator);
  if (!administrator && card.roles.length === 0 && card.tier === 'member' && card.titles.length === 0) return null;
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)}>
      {administrator && (
        <li>
          <Badge tone="info">{t('Card_Admin')}</Badge>
        </li>
      )}
      <RoleChips roles={card.roles} max={roles} />
      {card.tier !== 'member' && (
        <li>
          <Badge>{t(card.tier === 'regular' ? 'Card_Regular' : 'Card_Temporary')}</Badge>
        </li>
      )}
      {card.titles.map((title) => (
        <li key={`${title.kind}-${title.allTime}`}>
          <Badge tone="warn">
            {t(`Title_${titleKeys[title.kind]}_${title.allTime ? 'all' : 'week'}` as TextKey)}
            {title.times > 1 && ` ×${title.times}`}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

/** Free time, the game and the voice channel. */
export function NowLines({
  card,
  className,
}: {
  card: Pick<MemberCard, 'game' | 'voice'> & Partial<Pick<MemberCard, 'free'>>;
  className?: string;
}) {
  const t = useText();
  const { format } = useServer();
  const { free, game, voice } = card;
  const at = free?.at == null ? '' : format.minutes(Math.round(free.at * 60));
  return (
    <ul className={cn('space-y-2.5 text-small empty:hidden', className)}>
      {free && (
        <Line
          icon="availability"
          good={free.state === 'now'}
          note={
            free.state === 'now'
              ? at
                ? t('Card_Until', at)
                : t('Card_RestOfDay')
              : free.state === 'later' && t(free.tomorrow ? 'Card_FromTomorrow' : 'Card_FromToday', at)
          }
        >
          {t(free.state === 'now' ? 'Card_FreeNow' : free.state === 'later' ? 'Card_FreeLater' : 'Card_NotToday')}
        </Line>
      )}
      {game && (
        <Line
          icon="games"
          good
          note={format.duration(game.since)}
          picture={game.imageUrl && <GamePicture url={game.imageUrl} className="w-14 rounded-[3px]" />}
        >
          {t('Card_Playing', game.name)}
        </Line>
      )}
      {voice && (
        <Line icon="voice" good={!!voice.room}>
          {voice.room
            ? t('Card_InVoice', voice.room)
            : voice.last && t('Card_LastInVoice', lowerFirst(format.ago(voice.last)))}
        </Line>
      )}
    </ul>
  );
}

function Line({
  icon,
  good,
  note,
  picture,
  children,
}: {
  icon: IconName;
  good?: boolean;
  note?: ReactNode;
  picture?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon name={icon} className={cn('mt-px size-4.5', good ? 'text-mint' : 'text-text-subtle')} />
      <span className="min-w-0 flex-1 wrap-anywhere">
        {children}
        {note && <span className="text-text-subtle">, {note}</span>}
      </span>
      {picture}
    </li>
  );
}

/** For the middle of a sentence: "yesterday", but still "23 November". */
export const lowerFirst = (text: string) => text.slice(0, 1).toLocaleLowerCase() + text.slice(1);
