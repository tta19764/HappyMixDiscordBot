import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  cancelEventDate,
  cancelEventSeries,
  confirmEventDate,
  confirmEventSeries,
  type PlanEventDetails,
  type PlanEventPerson,
  setEventOrganizer,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { useServer } from '@/shell/ServerContext';
import { GoingButtons } from './EventsPage';
import { BackLink, Choice, Loaded, useChange } from './parts';
import { useEventAnswer } from './useEventAnswer';

const statuses = {
  pending: ['Ev_NotConfirmed', 'plain'],
  confirmed: ['Ev_Confirmed', 'good'],
  canceled: ['Ev_Canceled', 'live'],
} as const satisfies Record<PlanEventDetails['date']['status'], [TextKey, Tone]>;

export function EventPage({ eventId, date }: { eventId: string; date: string | undefined }) {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery({
    ...queries.event(eventId, date),
    // Another date of the same event keeps the page in place while it loads.
    placeholderData: (old) => (old?.eventId === eventId ? old : undefined),
  });
  return (
    <>
      <BackLink href={`/app/servers/${server.id}/events`}>{t('Ev_AllEvents')}</BackLink>
      <Loaded query={query} skeleton="mt-4 h-80">
        {(event) => <Details event={event} />}
      </Loaded>
    </>
  );
}

function Details({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const answer = useEventAnswer();
  const { eventId, title, date } = event;
  const [badge, tone] = statuses[date.status];
  const repeats = event.recurrence !== 'once';
  const over = new Date(date.end) <= new Date();
  const open = date.status !== 'canceled' && !over;
  const send = (going: boolean, allDates = false) =>
    answer({ eventId, date: date.date, title, going, before: date.mine, allDates });
  const lists: [TextKey, Tone, PlanEventPerson[]][] = [
    ['Ev_Going', 'good', event.people.filter((item) => item.answer === true)],
    ['Ev_NoAnswer', 'plain', event.people.filter((item) => item.answer === null)],
    ['Ev_Cant', 'live', event.people.filter((item) => item.answer === false)],
  ];
  return (
    <>
      <header className="mt-2 mb-6 flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-[1.375rem]/8 font-semibold wrap-anywhere md:text-[1.75rem]/9">{title}</h1>
          <p className="mt-1 text-text-muted">
            {format.fullDay(new Date(date.start))}, {format.time(date.start)}–{format.time(date.end)}.{' '}
            {event.groupName && `${event.groupName}. `}
            {event.isOrganizer ? t('Ev_ByYou') : t('Ev_By', person(event.organizerId).name)}
          </p>
        </div>
        <Badge tone={tone}>{t(badge)}</Badge>
      </header>
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-6">
          {event.isInvited && !event.isOrganizer && open && (
            <Card className="space-y-3 p-5">
              <h2 className="text-heading font-semibold">
                {t(date.mine === null ? 'Ev_AreYouComing' : date.mine ? 'Ev_YoureGoing' : 'Ev_YouCant')}
              </h2>
              <div className="flex flex-wrap gap-2">
                <GoingButtons mine={date.mine} onAnswer={send} className="max-md:w-full" />
                {repeats && (
                  <>
                    <Button variant="quiet" onClick={() => send(true, true)}>
                      {t('Ev_GoingAll')}
                    </Button>
                    <Button variant="quiet" onClick={() => send(false, true)}>
                      {t('Ev_CantAll')}
                    </Button>
                  </>
                )}
              </div>
            </Card>
          )}
          {event.description && <p className="max-w-prose whitespace-pre-line wrap-anywhere">{event.description}</p>}
          {lists.map(
            ([label, tone, people]) =>
              people.length > 0 && (
                <section key={label}>
                  <h2 className="mb-2.5 flex items-center gap-2 font-semibold">
                    {t(label)} <Badge tone={tone}>{people.length}</Badge>
                  </h2>
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-4 gap-y-2.5">
                    {people.map((item) => (
                      <li key={item.userId} className="min-w-0">
                        <PersonButton id={item.userId} className="group/person flex w-full items-center gap-3">
                          <Avatar
                            id={item.userId}
                            name={person(item.userId).name}
                            url={person(item.userId).avatarUrl}
                          />
                          <span className="min-w-0">
                            <span className="block truncate group-hover/person:underline">
                              {person(item.userId).name}
                              {item.userId === session.userId && ` (${t('Plan_You')})`}
                            </span>
                            <PersonNote item={item} organizer={event.organizerId} />
                          </span>
                        </PersonButton>
                      </li>
                    ))}
                  </ul>
                </section>
              ),
          )}
        </div>
        <aside className="space-y-4">
          {event.isOrganizer && open && <Organizer event={event} />}
          {event.dates.length > 1 && <Dates event={event} />}
          {event.isOrganizer && (
            <AppLink
              href={`/notifications/${server.id}/event/${eventId}`}
              className="icon-host flex items-center gap-2 px-1 text-small text-text-muted hover:text-text"
            >
              <Icon name="bell" className="size-4.5" />
              {t('Ev_Notifications')}
            </AppLink>
          )}
        </aside>
      </div>
    </>
  );
}

function PersonNote({ item, organizer }: { item: PlanEventPerson; organizer: string }) {
  const t = useText();
  const note: TextKey | undefined =
    item.userId === organizer
      ? 'Ev_Organizer'
      : item.afterConfirmation
        ? 'Ev_WithdrewLate'
        : item.withdrawn
          ? 'Ev_Withdrew'
          : item.notDelivered
            ? 'Ev_NotDelivered'
            : undefined;
  return (
    note && (
      <span
        className={cn(
          'block text-caption',
          item.afterConfirmation || item.notDelivered ? 'text-warn' : 'text-text-subtle',
        )}
      >
        {t(note)}
      </span>
    )
  );
}

function Dates({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { server, format } = useServer();
  const [all, setAll] = useState(false);
  const shown = 6;
  return (
    <Card className="p-5">
      <h2 className="text-heading font-semibold">{t('Ev_Dates')}</h2>
      <p className="mt-0.5 text-small text-text-subtle">
        {event.recurrence === 'daily'
          ? t('Ev_Daily')
          : format.list(event.weekdays.map((day) => format.weekday(day, 'short')))}
        {event.until && `, ${t('Ev_Until', format.dayMonth(noon(event.until)))}`}
      </p>
      <ul className="-mx-2 mt-2">
        {(all ? event.dates : event.dates.slice(0, shown)).map((item) => (
          <li key={item.date}>
            <AppLink
              href={`/app/servers/${server.id}/events/${event.eventId}?date=${item.date}`}
              aria-current={item.date === event.date.date ? 'date' : undefined}
              className="flex min-h-9.5 items-center gap-2 rounded-control px-2 text-small transition-colors duration-120 hover:bg-hover aria-[current]:bg-surface-2 aria-[current]:font-medium max-md:min-h-11"
            >
              <span className={cn('flex-1', item.status === 'canceled' && 'line-through')}>
                {format.shortDate(item.start)}
              </span>
              {item.mine && !event.isOrganizer && <Icon name="check" className="size-4 text-mint" />}
              <span className="text-text-subtle">
                {item.status === 'canceled' ? t('Ev_Canceled') : t.count('Next_PeopleGoing', item.going)}
              </span>
            </AppLink>
          </li>
        ))}
      </ul>
      {event.dates.length > shown && !all && (
        <Button variant="quiet" onClick={() => setAll(true)} className="mt-1 -ml-2 px-2">
          {t('Ev_AllDates', event.dates.length)}
        </Button>
      )}
    </Card>
  );
}

function Organizer({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { server } = useServer();
  const { eventId, date } = event;
  const path = { guildId: server.id, eventId };
  const [sheet, setSheet] = useState<'cancel' | 'handOver'>();
  const invited = event.people.length;
  const repeats = event.recurrence !== 'once';
  const pending = event.dates.filter((item) => item.status === 'pending').length;
  const confirm = useChange<boolean>({
    send: (all) =>
      all
        ? confirmEventSeries({ path, throwOnError: true })
        : confirmEventDate({ path: { ...path, date: date.date }, throwOnError: true }),
    done: (all) => t(all ? 'Ev_DoneConfirmAll' : 'Ev_DoneConfirm'),
  });
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-heading font-semibold">{t('Ev_YouOrganizeThis')}</h2>
      {date.status === 'pending' ? (
        <>
          <p className="text-small text-text-subtle">{t('Ev_ConfirmHint')}</p>
          <Button
            variant="primary"
            className="w-full"
            disabled={confirm.isPending}
            onClick={() => confirm.mutate(false)}
          >
            {t('Ev_Confirm', date.going, invited)}
          </Button>
        </>
      ) : (
        <p className="text-small text-text-subtle">{t('Ev_ConfirmedHint')}</p>
      )}
      {repeats && pending > 1 && (
        <Button className="w-full" disabled={confirm.isPending} onClick={() => confirm.mutate(true)}>
          {t('Ev_ConfirmAll', pending)}
        </Button>
      )}
      <Button className="w-full" disabled={invited < 2} onClick={() => setSheet('handOver')}>
        {t('Ev_HandOver')}
      </Button>
      <Button
        className="w-full border-transparent bg-transparent text-danger hover:bg-danger-tint"
        onClick={() => setSheet('cancel')}
      >
        {t(repeats ? 'Ev_CancelDateMore' : 'Ev_CancelMore')}
      </Button>
      <CancelSheet event={event} open={sheet === 'cancel'} close={() => setSheet(undefined)} />
      <HandOverSheet event={event} open={sheet === 'handOver'} close={() => setSheet(undefined)} />
    </Card>
  );
}

function CancelSheet({ event, open, close }: { event: PlanEventDetails; open: boolean; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const path = { guildId: server.id, eventId: event.eventId };
  const repeats = event.recurrence !== 'once';
  const cancel = useChange<boolean>({
    send: (all) =>
      all
        ? cancelEventSeries({ path, throwOnError: true })
        : cancelEventDate({ path: { ...path, date: event.date.date }, throwOnError: true }),
    done: (all) => t(all && repeats ? 'Ev_DoneCancelAll' : 'Ev_DoneCancel'),
    after: close,
  });
  const danger = 'w-full border-danger-line text-danger hover:border-danger hover:bg-danger-tint';
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t(repeats ? 'Ev_CancelDateTitle' : 'Ev_CancelTitle')}
      footer={
        <div className="space-y-2">
          <Button className={danger} disabled={cancel.isPending} onClick={() => cancel.mutate(false)}>
            {t(repeats ? 'Ev_CancelDate' : 'Ev_Cancel')}
          </Button>
          {repeats && (
            <Button className={danger} disabled={cancel.isPending} onClick={() => cancel.mutate(true)}>
              {t('Ev_CancelAll')}
            </Button>
          )}
          <Button className="w-full" onClick={close}>
            {t('Ev_Keep')}
          </Button>
        </div>
      }
    >
      <p>
        <b className="font-semibold">{event.title}</b>, {format.shortDate(event.date.start)},{' '}
        {format.time(event.date.start)}.
      </p>
      <p className="mt-2 text-text-muted">{t(repeats ? 'Ev_CancelDateBody' : 'Ev_CancelBody')}</p>
    </Sheet>
  );
}

function HandOverSheet({ event, open, close }: { event: PlanEventDetails; open: boolean; close: () => void }) {
  const t = useText();
  const { server, person } = useServer();
  const [chosen, setChosen] = useState<string>();
  const people = event.people
    .filter((item) => item.userId !== event.organizerId)
    .sort((a, b) => Number(b.answer ?? 0) - Number(a.answer ?? 0));
  const handOver = useChange<string>({
    send: (userId) =>
      setEventOrganizer({
        path: { guildId: server.id, eventId: event.eventId },
        body: { userId },
        throwOnError: true,
      }),
    done: (userId) => t('Ev_DoneHandOver', person(userId).name),
    after: close,
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Ev_HandOver')}
      description={t('Ev_HandOverBody')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!chosen || handOver.isPending}
          onClick={() => chosen && handOver.mutate(chosen)}
        >
          {chosen ? t('Ev_HandOverTo', person(chosen).name) : t('Ev_HandOver')}
        </Button>
      }
    >
      <ul className="space-y-2">
        {people.map(({ userId, answer }) => (
          <li key={userId}>
            <Choice aria-pressed={chosen === userId} onClick={() => setChosen(userId)}>
              <Avatar id={userId} name={person(userId).name} url={person(userId).avatarUrl} />
              <span className="min-w-0 flex-1 truncate">{person(userId).name}</span>
              {answer && <Badge tone="good">{t('Ev_Going')}</Badge>}
            </Choice>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
