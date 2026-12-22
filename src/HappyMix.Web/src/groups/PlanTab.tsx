import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { GroupPage as Group, GroupWeek, PlanEventDetails } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import { Badge, Bar, Button, LinkButton } from '@/components/ui';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { DayRow, DayScale, Legend } from '@/plan/DayRow';
import { GoingButtons } from '@/plan/EventsPage';
import { DayStrip, Loaded, Segments } from '@/plan/parts';
import { StartVote } from '@/plan/StartVote';
import { useEventAnswer } from '@/plan/useEventAnswer';
import { EndedVote, OpenVote } from '@/plan/VotesPage';
import { useServer } from '@/shell/ServerContext';
import { Block } from './parts';

const hour = (value: number) => `${String(value).padStart(2, '0')}:00`;

export function PlanTab({ group }: { group: Group }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.groupWeek(group.id))} skeleton="h-120">
      {(week) => <Week group={group} week={week} />}
    </Loaded>
  );
}

function Week({ group, week }: { group: Group; week: GroupWeek }) {
  const t = useText();
  const { server, format } = useServer();
  const [date, setDate] = useState(week.today);
  const day = week.days.find((item) => item.date === date);
  const eventsOn = (on: string) => week.events.filter((event) => format.dateOf(event.date.start) === on);
  const newEvent = (on: string, from: number) =>
    `/app/servers/${server.id}/events/new?groupId=${group.id}&date=${on}&from=${from * 60}`;
  const best = Math.max(0, ...(day?.freeByHour ?? []));
  const bestHour = day?.freeByHour.indexOf(best) ?? 0;
  return (
    <>
      <DayStrip from={week.today} value={date} onChange={setDate}>
        {(on) => {
          const most = Math.max(0, ...(week.days.find((item) => item.date === on)?.freeByHour ?? []));
          return (
            <>
              <Bar value={most / group.memberCount} tone="good" />
              <span className="text-caption text-text-subtle">{t('Grp_FreeOf', most, group.memberCount)}</span>
              {eventsOn(on)
                .slice(0, 2)
                .map((event) => (
                  <span key={event.eventId} className="truncate text-caption">
                    {format.time(event.date.start)} {event.title}
                  </span>
                ))}
            </>
          );
        }}
      </DayStrip>
      <Block
        className="mb-4"
        title={format.fullDay(noon(date))}
        aside={
          best > 0 && (
            <LinkButton href={newEvent(date, bestHour)}>
              <Icon name="plus" />
              {t('Grp_PlanAt', hour(bestHour))}
            </LinkButton>
          )
        }
      >
        <p className="-mt-2 mb-3 text-small text-text-subtle">
          {best > 0 ? t('Grp_MostFree', hour(bestHour), best, group.memberCount) : t('Board_EmptyTitle')}{' '}
          {t('Hours_Zone', week.timeZone)}.
        </p>
        {day && <FreeBoard day={day} events={eventsOn(date)} total={group.memberCount} />}
      </Block>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Block
          title={t('Grp_ComingUp')}
          aside={
            <LinkButton href={newEvent(date, best > 0 ? bestHour : 20)}>
              <Icon name="plus" />
              {t('Grp_PlanEvent')}
            </LinkButton>
          }
        >
          {week.events.length === 0 ? (
            <p className="text-text-muted">{t('Next_Empty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {week.events.map((event) => (
                <li key={`${event.eventId}-${event.date.date}`} className="py-4 first:pt-0 last:pb-0">
                  <EventDetails event={event} />
                </li>
              ))}
            </ul>
          )}
        </Block>
        <div className="space-y-4">
          {week.best.length > 0 && (
            <Block title={t('Grp_BestTimes')}>
              <ul className="divide-y divide-border">
                {week.best.map((time) => (
                  <li key={`${time.date}-${time.fromHour}`} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">
                        {format.shortDate(noon(time.date))}, {hour(time.fromHour)}–{hour(time.toHour)}
                      </span>
                      <span className="block text-small text-text-subtle">
                        {t('New_FreeAll', time.free, group.memberCount)}
                      </span>
                    </span>
                    <LinkButton href={newEvent(time.date, time.fromHour)}>{t('Grp_Plan')}</LinkButton>
                  </li>
                ))}
              </ul>
            </Block>
          )}
          <Votes group={group} />
        </div>
      </div>
    </>
  );
}

/** Everyone's hours on one day, with the events on them and how many are free each hour. */
export function FreeBoard({
  day,
  events,
  total,
  max,
}: {
  day: GroupWeek['days'][number];
  events: PlanEventDetails[];
  total: number;
  max?: number;
}) {
  const t = useText();
  const { person, session, format } = useServer();
  const minutes = (at: string) => {
    const [hours = 0, rest = 0] = format.time(at).split(':').map(Number);
    return hours * 60 + rest;
  };
  // Your own hours first, then those who have some.
  const people = day.people.toSorted(
    (a, b) =>
      Number(b.userId === session.userId) - Number(a.userId === session.userId) ||
      Number(b.spans.length > 0) - Number(a.spans.length > 0),
  );
  return (
    <>
      <DayScale />
      {people.slice(0, max).map(({ userId, spans }) => (
        <DayRow
          key={userId}
          label={
            <span className="truncate text-small">{userId === session.userId ? t('You') : person(userId).name}</span>
          }
          spans={spans}
          events={events
            .filter((event) => event.people.some((item) => item.userId === userId && item.answer === true))
            .map((event) => {
              const from = minutes(event.date.start);
              const to = minutes(event.date.end);
              return {
                date: event.date.date,
                eventId: event.eventId,
                title: event.title,
                from,
                to: to > from ? to : 1440,
              };
            })}
        />
      ))}
      <div className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-2 py-1 md:grid-cols-[9rem_minmax(0,1fr)] md:gap-3">
        <span className="text-small font-semibold">{t('Hours_Free')}</span>
        <span className="grid grid-cols-24 gap-px">
          {day.freeByHour.map((free, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: the index is the hour.
              key={index}
              title={t('New_FreeAt', hour(index), free, total)}
              className="relative grid h-7 place-items-center overflow-hidden rounded-[2px] bg-surface-2 text-caption"
            >
              <span className="absolute inset-0 bg-mint-tint" style={{ opacity: free / Math.max(1, total) }} />
              <span className="relative max-md:text-[0.5625rem]">{free || ''}</span>
            </span>
          ))}
        </span>
      </div>
      <Legend kinds={['free', 'maybe', 'doNotDisturb', 'event']} />
    </>
  );
}

function EventDetails({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const answer = useEventAnswer();
  const { eventId, title, date } = event;
  const who = (label: string, ids: string[]) =>
    ids.length > 0 && (
      <div className="flex gap-3">
        <dt className="w-24 shrink-0 text-text-subtle">
          {label} ({ids.length})
        </dt>
        <dd className="min-w-0 wrap-anywhere">
          {format.list(ids.map((id) => (id === session.userId ? t('You') : person(id).name)))}
        </dd>
      </div>
    );
  const having = (value: boolean | null) =>
    event.people.filter((item) => item.answer === value).map((item) => item.userId);
  const repeat = { once: undefined, daily: 'Ev_Daily', weekly: 'Ev_Weekly' } as const;
  const note = repeat[event.recurrence];
  return (
    <div className="flex gap-4">
      <time dateTime={date.start} className="w-12 shrink-0 text-center">
        <span className="block text-heading font-semibold">{Number(format.dateOf(date.start).slice(8))}</span>
        <span className="block text-caption text-text-subtle">
          {format.weekday(format.dateOf(date.start), 'short')}
        </span>
      </time>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="flex flex-wrap items-center gap-2">
          <AppLink
            href={`/app/servers/${server.id}/events/${eventId}?date=${date.date}`}
            className="font-semibold wrap-anywhere hover:underline"
          >
            {title}
          </AppLink>
          <Badge tone={date.status === 'confirmed' ? 'good' : date.status === 'canceled' ? 'live' : 'plain'}>
            {t(
              date.status === 'confirmed'
                ? 'Ev_Confirmed'
                : date.status === 'canceled'
                  ? 'Ev_Canceled'
                  : 'Ev_NotConfirmed',
            )}
          </Badge>
        </p>
        <p className="text-small text-text-subtle">
          {format.time(date.start)}–{format.time(date.end)}
          {note && `, ${t(note).toLocaleLowerCase()}`}.{' '}
          {event.isOrganizer ? t('Ev_ByYou') : t('Ev_By', person(event.organizerId).name)}
        </p>
        {event.description && <p className="text-text-muted">{event.description}</p>}
        <dl className="space-y-1 text-small">
          {who(t('Ev_Going'), having(true))}
          {who(t('Ev_Cant'), having(false))}
          {who(t('Ev_NoAnswer'), having(null))}
        </dl>
        {event.isInvited && !event.isOrganizer && date.status !== 'canceled' && (
          <GoingButtons
            mine={date.mine}
            onAnswer={(going) => answer({ eventId, date: date.date, title, going, before: date.mine })}
          />
        )}
      </div>
    </div>
  );
}

function Votes({ group }: { group: Group }) {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.votes);
  const [view, setView] = useState<'open' | 'ended'>('open');
  const [starting, setStarting] = useState(false);
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <h2 className="flex-1 text-heading font-semibold">{t('Polls_Title')}</h2>
        <Button onClick={() => setStarting(true)}>
          <Icon name="plus" />
          {t('Vote_Start')}
        </Button>
      </div>
      <Segments
        label={t('Polls_Title')}
        fill
        value={view}
        onChange={setView}
        options={[
          { value: 'open', label: t('Vote_Active') },
          { value: 'ended', label: t('Vote_Results') },
        ]}
      />
      <Loaded query={query}>
        {({ open, ended, coins }) => {
          const here = (view === 'open' ? open : ended).filter((vote) => vote.groupId === group.id);
          if (here.length === 0)
            return <p className="text-text-muted">{t(view === 'open' ? 'Vote_EmptyTitle' : 'Vote_NoResults')}</p>;
          return here.map((vote) =>
            view === 'open' ? (
              <OpenVote key={vote.pollId} vote={vote} coins={coins} />
            ) : (
              <EndedVote key={vote.pollId} vote={vote} />
            ),
          );
        }}
      </Loaded>
      <StartVote
        open={starting}
        close={() => setStarting(false)}
        onStarted={() => setView('open')}
        forGroup={group.id}
      />
    </section>
  );
}
