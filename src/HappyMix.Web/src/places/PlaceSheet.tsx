import { useState } from 'react';
import { leaveVisit, type PlaceCard, removePlace, removeVisit, type VisitCard } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, IconButton, LinkButton } from '@/components/ui';
import { type Action, ActionMenu, Confirm } from '@/groups/parts';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { EditPlace, EditVisit } from './EditPlace';
import { googleMaps } from './map';
import { Price, Stars } from './parts';
import { digitsOf, kindText, placeParts } from './rules';

/** A place with everyone's reviews. */
export function PlaceSheet({ place, places, close }: { place: PlaceCard; places: PlaceCard[]; close: () => void }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [open, setOpen] = useState<'place' | 'remove' | 'visit' | VisitCard>();
  const done = () => setOpen(undefined);
  const remove = useChange({
    refresh: placeParts,
    send: () => removePlace({ path: { guildId: server.id, id: place.id }, throwOnError: true }),
    done: 'Places_Removed',
    after: close,
  });
  if (open === 'place') return <EditPlace place={place} places={places} close={done} />;
  if (open === 'remove')
    return (
      <Confirm
        open
        close={done}
        title={t('Places_RemovePlace')}
        action={t('Places_RemovePlace')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      >
        <p className="font-medium text-text">{place.name}</p>
        <p>{t('Places_RemoveSure')}</p>
      </Confirm>
    );
  if (open) return <EditVisit place={place} visit={open === 'visit' ? undefined : open} close={done} />;
  const actions: Action[] = [];
  if (place.canChange)
    actions.push({ icon: 'pencil', label: t('Places_ChangePlace'), onSelect: () => setOpen('place') });
  if (place.canRemove)
    actions.push({ icon: 'bin', label: t('Places_RemovePlace'), onSelect: () => setOpen('remove'), danger: true });
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={place.name}
      footer={
        <Button variant="primary" className="w-full" onClick={() => setOpen('visit')}>
          <Icon name="plus" />
          {t('Places_AddVisit')}
        </Button>
      }
    >
      <div className="mb-4 flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <p className="flex flex-wrap items-center gap-2">
            <Badge>{t(kindText(place.kind))}</Badge>
            {place.price && (
              <Badge>
                <Price price={place.price} />
              </Badge>
            )}
            {place.stars !== null && (
              <span>
                <Stars stars={place.stars} /> {format.number(place.stars, digitsOf(place.stars))}
              </span>
            )}
          </p>
          <p className="text-caption text-text-subtle">{t('Places_AddedBy', person(place.addedBy).name)}</p>
        </div>
        {actions.length > 0 && (
          <ActionMenu
            trigger={
              <IconButton label={t('Places_Actions', place.name)}>
                <Icon name="more" />
              </IconButton>
            }
            actions={actions}
          />
        )}
      </div>
      <LinkButton href={googleMaps(place)} target="_blank" rel="noreferrer" className="w-full">
        <Icon name="external" />
        {t('Places_OpenGoogle')}
      </LinkButton>
      {place.visits.length === 0 ? (
        <p className="mt-5 text-text-muted">{t('Places_NoVisits')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {place.visits.map((visit) => (
            <Visit key={visit.id} visit={visit} onEdit={() => setOpen(visit)} />
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function Visit({ visit, onEdit }: { visit: VisitCard; onEdit: () => void }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const { name, avatarUrl } = person(visit.userId);
  const path = { guildId: server.id, id: visit.id };
  const remove = useChange({
    refresh: placeParts,
    send: () => removeVisit({ path, throwOnError: true }),
    done: 'Places_Removed',
  });
  const leave = useChange({
    refresh: placeParts,
    send: () => leaveVisit({ path, throwOnError: true }),
    done: 'Places_LeftVisit',
  });
  const actions: Action[] = [];
  if (visit.userId === session.userId)
    actions.push({ icon: 'pencil', label: t('Places_ChangeVisit'), onSelect: onEdit });
  if (visit.with.includes(session.userId))
    actions.push({ icon: 'close', label: t('Places_NotThere'), onSelect: () => leave.mutate() });
  if (visit.userId === session.userId || server.administrator)
    actions.push({ icon: 'bin', label: t('Places_RemoveVisit'), onSelect: () => remove.mutate(), danger: true });
  return (
    <li className="py-4">
      <div className="flex items-center gap-3">
        <PersonButton id={visit.userId} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar id={visit.userId} name={name} url={avatarUrl} />
          <span className="min-w-0">
            <span className="block font-medium wrap-anywhere">{name}</span>
            <span className="block text-caption text-text-subtle">{format.date(noon(visit.day))}</span>
          </span>
        </PersonButton>
        <Stars stars={visit.stars} />
        {actions.length > 0 && (
          <ActionMenu
            trigger={
              <IconButton label={t('Places_Actions', name)}>
                <Icon name="more" />
              </IconButton>
            }
            actions={actions}
          />
        )}
      </div>
      {visit.text && <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{visit.text}</p>}
      {visit.with.length > 0 && (
        <p className="mt-2 text-small text-text-muted wrap-anywhere">
          {t('Places_WithPeople', format.list(visit.with.map((id) => person(id).name)))}
        </p>
      )}
    </li>
  );
}
