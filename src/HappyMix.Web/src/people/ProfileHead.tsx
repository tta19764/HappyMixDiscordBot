import type { ReactNode } from 'react';
import type { MemberCard } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Dressed } from '@/looks/Dressed';
import { PersonName } from '@/looks/PersonName';
import { useServer } from '@/shell/ServerContext';
import { Backdrop, overPicture } from './Backdrop';
import { Badges } from './CardView';
import type { Background } from './card';

/** The top of someone's page: their background, picture, name and what they wear. A picture given here isn't saved yet. */
export function ProfileHead({
  card,
  picture,
  heading: Name = 'h1',
  notes,
  children,
}: {
  card: MemberCard;
  picture?: Background | null;
  heading?: 'h1' | 'p';
  /** Under the badges. */
  notes?: ReactNode;
  /** What can be done with the profile. */
  children?: ReactNode;
}) {
  const { person } = useServer();
  const { name, avatarUrl } = person(card.userId);
  return (
    <Dressed id={card.userId}>
      <Backdrop card={card} picture={picture} shape="wide" plain="h-20 md:h-28" tall="aspect-3/1 max-h-64 w-full" />
      <div
        style={overPicture(card, 'wide')}
        className="flex flex-wrap items-end gap-x-5 gap-y-3 px-4 pb-4 md:px-6 md:pb-5"
      >
        <Avatar
          id={card.userId}
          name={name}
          url={avatarUrl}
          className="relative -mt-10 size-20 text-display ring-4 ring-surface md:-mt-12 md:size-28"
        />
        <div className="min-w-0 flex-1 basis-60 pt-3">
          <Name className="text-[1.375rem]/8 font-semibold wrap-anywhere md:text-[1.75rem]/9">
            <PersonName id={card.userId} wrap />
          </Name>
          {card.about && <p className="text-text-muted wrap-anywhere">{card.about}</p>}
          <Badges card={card} roles={12} className="mt-2" />
          {notes}
        </div>
        {children && <div className="flex gap-2 max-md:w-full">{children}</div>}
      </div>
    </Dressed>
  );
}
