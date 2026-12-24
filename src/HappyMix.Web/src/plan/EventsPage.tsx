import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { PlanEvent } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { colorOf } from '@/components/colorOf';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, LinkButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { Avatars, DayStrip, Empty, Loaded, PlanFrame, Segments } from './parts';
import { useEventAnswer } from './useEventAnswer';

const filters = ['all', 'waiting', 'going', 'mine'] as const;
type Filter = (typeof filters)[number];
const labels: Record<Filter, TextKey> = {
  all: 'Ev_All',
  waiting: 'Ev_Waiting',
  going: 'Ev_ImGoing',
  mine: 'Ev_IOrganize',
};

const isWaiting = (event: PlanEvent) => event.mine === null && event.status !== 'canceled';
const matches = (event: PlanEvent, filter: Filter) =>
  filter === 'all' ||
  (filter === 'waiting' ? isWaiting(event) : filter === 'going' ? event.mine === true : event.isOrganizer);
export const eventColor = (event: Pick<PlanEvent, 'groupId' | 'eventId'>) => colorOf(event.groupId ?? event.eventId);

export function EventsPage() {
  const t = useText();
  const { server, queries } = useServer();
  return (
    <PlanFrame
      action={
        <LinkButton variant="primary" href={`/app/servers/${server.id}/events/new`}>
          <Icon name="plus" />
          {t('Action_NewEvent')}
        </LinkButton>
      }
    >
      <Loaded query={useQuery(queries.events)} skeleton="h-80">
        {(events) => <Events events={events} />}
      </Loaded>
    </PlanFrame>
  );
}

function Events({ events }: { events: PlanEvent[] }) {
  const t = useText();
  const { server, format } = useServer();
  const [filter, setFilter] = useState<Filter>('all');
  const [day, setDay] = useState<string>();
  const waiting = events.filter(isWaiting).length;
  const dayOf = (event: PlanEvent) => format.dateOf(event.start);
  const days = Map.groupBy(
    events.filter((event) => matches(event, filter) && (!day || dayOf(event) === day)),
    dayOf,
  );
  return (
    <>
      <DayStrip
        from={format.dateOf(new Date())}
        value={day}
        onChange={(date) => setDay(date === day ? undefined : date)}
      >
        {(date) => {
          const here = events.filter((event) => dayOf(event) === date);
          return (
            <>
              {here.slice(0, 3).map((event) => (
                <span key={event.eventId} className="flex min-w-0 items-center gap-1.5 text-caption">
                  <span className={cn('h-3.5 w-0.75 shrink-0 rounded-full', eventColor(event))} />
                  <span className={cn('truncate', event.status === 'canceled' && 'text-text-subtle line-through')}>
                    {format.time(event.start)} {event.title}
                  </span>
                </span>
              ))}
              {here.length > 3 && <span className="text-caption text-text-subtle">+{here.length - 3}</span>}
            </>
          );
        }}
      </DayStrip>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={filter}
          onChange={setFilter}
          options={filters.map((value) => ({
            value,
            label: (
              <>
                {t(labels[value])}
                {value === 'waiting' && waiting > 0 && <span className="text-warn">{waiting}</span>}
              </>
            ),
          }))}
        />
        {day && (
          <Button variant="quiet" onClick={() => setDay(undefined)}>
            {t('Ev_WholeWeek')}
          </Button>
        )}
      </div>
      {days.size === 0 ? (
        <div className="mt-5">
          <Empty
            title={t(events.length === 0 ? 'Ev_EmptyTitle' : 'Ev_NothingTitle')}
            body={t(events.length === 0 ? 'Ev_EmptyBody' : 'Ev_NothingBody')}
          >
            <LinkButton variant="primary" href={`/app/servers/${server.id}/events/new${day ? `?date=${day}` : ''}`}>
              {t('Action_NewEvent')}
            </LinkButton>
          </Empty>
        </div>
      ) : (
        [...days].map(([date, list]) => (
          <section key={date}>
            <h2 className="mt-5 mb-2 text-small font-semibold text-text-subtle">
              {list[0] && dayTitle(list[0].start)}
            </h2>
            <ul className="space-y-2">
              {list.map((event) => (
                <EventRow key={`${event.eventId}-${event.date}`} event={event} />
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );

  function dayTitle(at: string) {
    const away = format.daysAway(at);
    const full = format.fullDay(new Date(at));
    return away === 0 || away === 1 ? `${format.day(at)}, ${full}` : full;
  }
}

function EventRow({ event }: { event: PlanEvent }) {
  const t = useText();
  const { server, format } = useServer();
  const answer = useEventAnswer();
  const { eventId, date, title, mine } = event;
  const canceled = event.status === 'canceled';
  const repeat = { once: undefined, daily: 'Ev_Daily', weekly: 'Ev_Weekly' } as const;
  const note = repeat[event.recurrence];
  return (
    <li className="page-in">
      <Card className="flex items-center gap-x-4 gap-y-3 px-4 py-3 transition-colors duration-120 hover:border-border-hover max-md:flex-wrap">
        <time dateTime={event.start} className="w-12 font-mono text-small">
          {format.time(event.start)}
        </time>
        <span className={cn('w-0.75 self-stretch rounded-full', eventColor(event))} />
        <div className="min-w-0 flex-1">
          <AppLink
            href={`/app/servers/${server.id}/events/${eventId}?date=${date}`}
            className={cn('font-semibold wrap-anywhere hover:underline', canceled && 'line-through')}
          >
            {title}
          </AppLink>
          <p className="text-small text-text-subtle">
            {[event.groupName, note && t(note), t('Ev_GoingOf', event.going.length, event.invited)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className="max-lg:hidden">
          <Avatars ids={event.going} />
        </span>
        {canceled ? (
          <Badge tone="live">{t('Ev_Canceled')}</Badge>
        ) : event.isOrganizer ? (
          <Badge tone={event.status === 'confirmed' ? 'good' : 'plain'}>
            {t(event.status === 'confirmed' ? 'Ev_Confirmed' : 'Ev_YouOrganize')}
          </Badge>
        ) : (
          <GoingButtons
            mine={mine}
            onAnswer={(going) => answer({ eventId, date, title, going, before: mine })}
            className="max-md:w-full"
          />
        )}
      </Card>
    </li>
  );
}

/** Going or can't, with the present answer marked. It can always be changed. */
export function GoingButtons({
  mine,
  onAnswer,
  className,
}: {
  mine: boolean | null;
  onAnswer: (going: boolean) => void;
  className?: string;
}) {
  const t = useText();
  return (
    <fieldset aria-label={t('Ev_Answer')} className={cn('flex gap-2', className)}>
      {([true, false] as const).map((going) => (
        <Button
          key={String(going)}
          variant={mine === null && going ? 'primary' : 'secondary'}
          aria-pressed={mine === going}
          onClick={() => mine !== going && onAnswer(going)}
          className={cn(
            'max-md:flex-1',
            mine === going && (going ? 'border-mint bg-mint-tint text-mint' : 'border-border-hover'),
            mine !== null && mine !== going && 'border-transparent bg-transparent text-text-muted',
          )}
        >
          {mine === going && <Icon name="check" className="size-4" />}
          {t(going ? 'Needs_Going' : 'Needs_Cant')}
        </Button>
      ))}
    </fieldset>
  );
}
