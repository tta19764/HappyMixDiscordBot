import type { LookKind } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { useServer } from '@/shell/ServerContext';
import { BadgeIcon } from './BadgeIcon';
import { Effect } from './Dressed';
import { nothing } from './kinds';
import { PersonName } from './PersonName';
import { Worn } from './worn';

/** What a look is like, on one's own picture and name. It moves as it does when worn. */
export function Sample({ id, kind }: { id: string; kind: LookKind }) {
  const { session, person } = useServer();
  const { name, avatarUrl } = person(session.userId);
  return (
    <Worn value={() => ({ ...nothing, [kind]: id })}>
      <span
        aria-hidden="true"
        className="look-sample relative isolate grid h-22 w-full place-items-center overflow-hidden rounded-control bg-surface-2 px-2"
      >
        {kind === 'frame' ? (
          <Avatar id={session.userId} name={name} url={avatarUrl} className="size-13 text-body" />
        ) : kind === 'badge' ? (
          <BadgeIcon look={id} className="size-9" />
        ) : kind === 'name' || kind === 'font' || kind === 'plate' ? (
          <PersonName id={session.userId} className="max-w-full text-heading font-semibold" />
        ) : (
          <Effect look={id} />
        )}
      </span>
    </Worn>
  );
}
