import { Popover } from '@base-ui/react/popover';
import { useQuery } from '@tanstack/react-query';
import { type ComponentProps, lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { menuPopup } from '@/components/menu';
import { Button, LinkButton, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Dressed } from '@/looks/Dressed';
import { useServer } from '@/shell/ServerContext';
import { CardView } from './CardView';
import { asSeen, profileHref } from './card';

const EditCard = lazy(() => import('./EditCard'));
const cards = Popover.createHandle<string>();
const opened = new EventTarget();

/** Opens the choices for one's own mini profile. */
export function editMyCard() {
  cards.close();
  opened.dispatchEvent(new Event('edit'));
}

/** A name or picture that opens the person's mini profile. */
export function PersonButton({ id, className, ...props }: { id: string } & ComponentProps<'button'>) {
  return (
    <Popover.Trigger
      handle={cards}
      payload={id}
      className={cn('min-w-0 cursor-pointer rounded-control text-left', className)}
      {...props}
    />
  );
}

/** The same with a mini profile of its own, for inside a sheet: there the page's one would count as outside. */
export function PersonInSheet({
  id,
  className,
  leave,
  children,
}: {
  id: string;
  className?: string;
  leave: () => void;
  children: ReactNode;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger className={cn('min-w-0 cursor-pointer rounded-control text-left', className)}>
        {children}
      </Popover.Trigger>
      <Popup id={id} leave={leave} />
    </Popover.Root>
  );
}

/** The one mini profile of the page: it opens next to whichever name was pressed. */
export function PersonCards() {
  const [editing, setEditing] = useState(false);
  // The choices load the first time they are opened.
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    const open = () => {
      setEdited(true);
      setEditing(true);
    };
    opened.addEventListener('edit', open);
    return () => opened.removeEventListener('edit', open);
  }, []);
  return (
    <>
      <Popover.Root handle={cards}>{({ payload }) => <Popup id={payload} leave={() => cards.close()} />}</Popover.Root>
      {edited && (
        <Suspense>
          <EditCard open={editing} onOpenChange={setEditing} />
        </Suspense>
      )}
    </>
  );
}

function Popup({ id, leave }: { id: string | undefined; leave: () => void }) {
  return (
    <Popover.Portal>
      <Popover.Positioner
        side="bottom"
        align="start"
        sideOffset={6}
        collisionPadding={12}
        collisionAvoidance={{ side: 'shift' }}
        className="z-50"
      >
        <Popover.Popup
          className={cn(
            menuPopup,
            'max-h-[calc(100dvh-1.5rem)] w-80 max-w-(--available-width) origin-(--transform-origin) overflow-y-auto p-0 pb-4',
            'motion-safe:transition-[opacity,scale] motion-safe:data-ending-style:scale-97 motion-safe:data-starting-style:scale-97',
          )}
        >
          {id && <Content id={id} leave={leave} />}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

function Content({ id, leave }: { id: string; leave: () => void }) {
  const t = useText();
  const { server, session, queries, person } = useServer();
  const { data: card, error, refetch } = useQuery(queries.card(id));
  const title = <Popover.Title className="sr-only">{t('Card_Open', person(id).name)}</Popover.Title>;
  if (!card)
    return (
      <>
        {title}
        {error ? (
          <div className="space-y-3 px-4 pt-4 text-small">
            <p>{error.message || t('Error_Block')}</p>
            <Button onClick={() => void refetch()}>
              <Icon name="refresh" />
              {t('Error_Retry')}
            </Button>
          </div>
        ) : (
          <div role="status" aria-label={t('Loading')} className="space-y-3 px-4 pt-4">
            <Skeleton className="size-16 rounded-full bg-surface-2" />
            <Skeleton className="h-6 w-40 bg-surface-2" />
            <Skeleton className="h-24 bg-surface-2" />
          </div>
        )}
      </>
    );
  const mine = id === session.userId;
  return (
    <Dressed id={id} className="-mb-4 pb-4">
      {title}
      <CardView card={card.mine ? asSeen(card, card.mine) : card} />
      <div className="mt-4 flex flex-wrap gap-2 px-4">
        <LinkButton href={profileHref(server.id, mine ? undefined : id)} onClick={leave} className="flex-1 px-3">
          <Icon name="me" />
          {t('Card_Profile')}
        </LinkButton>
        {mine && (
          <Button
            onClick={() => {
              leave();
              editMyCard();
            }}
            className="flex-1 px-3"
          >
            <Icon name="pencil" />
            {t('Card_Edit')}
          </Button>
        )}
        {server.administrator && (
          <LinkButton
            href={`/app/servers/${server.id}/settings/members/${id}`}
            aria-label={t('Mem_Everything')}
            title={t('Mem_Everything')}
            onClick={leave}
            className="px-3"
          >
            <Icon name="admin" />
          </LinkButton>
        )}
      </div>
    </Dressed>
  );
}
