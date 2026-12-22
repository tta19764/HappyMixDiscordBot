import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { createEvent, type DayOfWeek, type EventRecurrence } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { addDays, noon, weekdays } from '@/lib/format';
import { useText } from '@/lib/useText';
import { uuid } from '@/lib/uuid';
import { useServer } from '@/shell/ServerContext';
import { HourPicker } from './HourPicker';
import { PeoplePicker } from './PeoplePicker';
import { Avatars, BackLink, Choice, DayStrip, Field, inputClass, Loaded, More, Segments, useChange } from './parts';
import { dayEnd, freeByHour, isFreeAll, toMinutes, toTime } from './spans';

export interface NewEventStart {
  date?: string;
  /** Minutes of the day. */
  from?: number;
  groupId?: string;
}

const weekdayOf = (date: string) => weekdays[(noon(date).getUTCDay() + 6) % 7] ?? 'monday';
const maxPeople = 50;

/** A new event in three steps: who, when (with everyone's free hours in view) and what. */
export function NewEventPage({ start }: { start: NewEventStart }) {
  const t = useText();
  const navigate = useNavigate();
  const { server, session, queries, person, format } = useServer();
  const today = format.dateOf(new Date());
  const [requestId] = useState(uuid);
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<'group' | 'people'>();
  const [groupId, setGroupId] = useState(start.groupId);
  const [people, setPeople] = useState<string[]>([]);
  const [date, setDate] = useState(start.date && start.date >= today ? start.date : today);
  const [from, setFrom] = useState(start.from ?? 20 * 60);
  const [to, setTo] = useState(Math.min(dayEnd, (start.from ?? 20 * 60) + 120));
  const [repeat, setRepeat] = useState<EventRecurrence>('once');
  const [days, setDays] = useState<DayOfWeek[]>();
  const [weeks, setWeeks] = useState(4);
  const [timeZone, setTimeZone] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const groups = useQuery(queries.eventGroups);
  const byGroup = (kind ?? (groups.data?.length === 0 ? 'people' : 'group')) === 'group';
  const group = groups.data?.find((item) => item.id === groupId);
  const invited = (byGroup ? (group?.memberIds ?? []) : people).filter((id) => id !== session.userId);
  const ready = byGroup ? group !== undefined : people.length > 0;
  const chosenDays = days ?? [weekdayOf(date)];
  const until = repeat === 'once' ? undefined : addDays(date, weeks * 7 - 1);

  const board = useQuery({ ...queries.board(byGroup ? { groupId } : { people }, date), enabled: ready });
  const rows = board.data?.rows ?? [];
  // The board has one day, so a time after midnight is compared up to midnight. Another zone's hours can't be compared.
  const lastMinute = to > from ? to : dayEnd;
  const busy = rows.filter((row) => !isFreeAll(row, from, lastMinute));

  const create = useChange({
    send: async () => {
      const { data } = await createEvent({
        path: { guildId: server.id },
        body: {
          requestId,
          groupId: byGroup ? (groupId ?? null) : null,
          people: byGroup ? null : people,
          title: title.trim(),
          description: description.trim() || null,
          date,
          start: toTime(from),
          end: toTime(to),
          timeZone: timeZone || null,
          recurrence: repeat,
          weekdays: repeat === 'weekly' ? chosenDays : null,
          until: until ?? null,
        },
        throwOnError: true,
      });
      await navigate({
        to: '/servers/$serverId/events/$eventId',
        params: { serverId: server.id, eventId: data.eventId },
      });
    },
    done: () => t.count('New_Done', invited.length),
  });

  const back = `/app/servers/${server.id}/events`;
  const steps = [t('New_Who'), t('New_When'), t('New_What')];
  const canGo = (target: number) => target === 1 || ready;
  return (
    <>
      <BackLink href={back}>{t('Ev_AllEvents')}</BackLink>
      <h1 className="mt-2 mb-5 text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Action_NewEvent')}</h1>
      <ol className="mb-6 flex gap-2">
        {steps.map((label, index) => (
          <li key={label} className="flex-1">
            <button
              type="button"
              disabled={!canGo(index + 1)}
              aria-current={step === index + 1 ? 'step' : undefined}
              onClick={() => setStep(index + 1)}
              className={cn(
                'w-full border-t-3 pt-2 text-left text-small font-medium transition-colors duration-180 max-md:min-h-11',
                index + 1 === step
                  ? 'border-brand'
                  : index + 1 < step
                    ? 'border-mint-fill text-text-muted'
                    : 'border-border text-text-subtle',
              )}
            >
              {index + 1}. {label}
            </button>
          </li>
        ))}
      </ol>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (step < 3) ready && setStep(step + 1);
          else if (title.trim()) create.mutate();
        }}
        className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_19rem]"
      >
        <div key={step} className="page-in min-w-0 space-y-5">
          {step === 1 && (
            <>
              <h2 className="text-heading font-semibold">{t('New_WhoTitle')}</h2>
              <Loaded query={groups} skeleton="h-40">
                {(list) => (
                  <>
                    <Segments
                      label={t('New_WhoTitle')}
                      value={byGroup ? 'group' : 'people'}
                      onChange={setKind}
                      options={[
                        { value: 'group', label: t('New_Group') },
                        { value: 'people', label: t('New_People') },
                      ]}
                    />
                    {!byGroup ? (
                      <PeoplePicker value={people} onChange={setPeople} max={maxPeople} />
                    ) : list.length === 0 ? (
                      <p className="text-text-muted">{t('New_NoGroups')}</p>
                    ) : (
                      <ul className="grid gap-2 sm:grid-cols-2">
                        {list.map((item) => (
                          <li key={item.id}>
                            <Choice aria-pressed={groupId === item.id} onClick={() => setGroupId(item.id)}>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold">{item.name}</span>
                                <span className="text-small text-text-subtle">{t.count('Members', item.members)}</span>
                              </span>
                              <Avatars ids={item.memberIds ?? []} max={3} />
                            </Choice>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </Loaded>
            </>
          )}
          {step === 2 && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex-1 text-heading font-semibold">{t('New_WhenTitle')}</h2>
                <label className="flex items-center gap-2 text-small text-text-muted">
                  {t('New_OtherDate')}
                  <input
                    type="date"
                    required
                    min={today}
                    value={date}
                    onChange={(event) => event.target.value && setDate(event.target.value)}
                    className={cn(inputClass, 'w-auto')}
                  />
                </label>
              </div>
              <DayStrip from={today} value={date} onChange={setDate} />
              <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h3 className="flex-1 font-semibold">{t('New_FreeTitle')}</h3>
                  <span className="text-small text-text-subtle">{t('New_Drag')}</span>
                </div>
                <HourPicker
                  counts={freeByHour(rows)}
                  total={rows.length}
                  from={from}
                  to={to}
                  onPick={(first, last) => {
                    setFrom(first);
                    setTo(last);
                  }}
                />
                <div className="flex flex-wrap items-end gap-3">
                  <Field label={t('Plan_From')}>
                    <input
                      type="time"
                      required
                      value={toTime(from)}
                      onChange={(event) => event.target.value && setFrom(toMinutes(event.target.value))}
                      className={cn(inputClass, 'w-32')}
                    />
                  </Field>
                  <Field label={t('Plan_To')}>
                    <input
                      type="time"
                      required
                      value={toTime(to)}
                      onChange={(event) => event.target.value && setTo(toMinutes(event.target.value, true))}
                      className={cn(inputClass, 'w-32')}
                    />
                  </Field>
                  {rows.length > 0 && !timeZone && (
                    <span className="pb-2.5">
                      <Badge tone={busy.length === 0 ? 'good' : 'warn'}>
                        {t('New_FreeAll', rows.length - busy.length, rows.length)}
                      </Badge>
                    </span>
                  )}
                </div>
                {to <= from && <p className="text-small text-text-subtle">{t('New_NextDay')}</p>}
              </Card>
              <div className="space-y-3">
                <h3 className="font-semibold">{t('New_Repeat')}</h3>
                <div className="flex flex-wrap items-center gap-3">
                  <Segments
                    label={t('New_Repeat')}
                    value={repeat}
                    onChange={setRepeat}
                    options={[
                      { value: 'once', label: t('New_Once') },
                      { value: 'daily', label: t('Ev_Daily') },
                      { value: 'weekly', label: t('Ev_Weekly') },
                    ]}
                  />
                  {repeat !== 'once' && (
                    <select
                      aria-label={t('New_HowLong')}
                      value={weeks}
                      onChange={(event) => setWeeks(Number(event.target.value))}
                      className={cn(inputClass, 'w-auto')}
                    >
                      {(repeat === 'daily' ? [1, 2, 4, 8, 12] : [2, 4, 8, 12, 26]).map((count) => (
                        <option key={count} value={count}>
                          {t.count('New_ForWeeks', count)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {repeat === 'weekly' && (
                  <fieldset aria-label={t('New_Weekdays')} className="flex flex-wrap gap-1.5">
                    {weekdays.map((day) => {
                      const on = chosenDays.includes(day);
                      return (
                        <Button
                          key={day}
                          aria-pressed={on}
                          onClick={() => {
                            const next = on ? chosenDays.filter((item) => item !== day) : [...chosenDays, day];
                            if (next.length > 0) setDays(next);
                          }}
                          className="px-3 aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
                        >
                          {format.weekday(day, 'short')}
                        </Button>
                      );
                    })}
                  </fieldset>
                )}
              </div>
              <More>
                <Field label={t('New_TimeZone')} hint={t('New_TimeZoneHint')}>
                  <select
                    value={timeZone}
                    onChange={(event) => setTimeZone(event.target.value)}
                    className={cn(inputClass, 'max-w-80')}
                  >
                    <option value="">{t('New_ServerZone', server.timeZone)}</option>
                    {Intl.supportedValuesOf('timeZone')
                      .filter((zone) => zone !== server.timeZone)
                      .map((zone) => (
                        <option key={zone}>{zone}</option>
                      ))}
                  </select>
                </Field>
              </More>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="text-heading font-semibold">{t('New_WhatTitle')}</h2>
              <Field label={t('New_Title')}>
                <input
                  required
                  maxLength={80}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={t('New_TitleExample')}
                  className={inputClass}
                />
              </Field>
              <Field label={t('New_Description')} hint={t('New_Optional')}>
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className={cn(inputClass, 'py-2')}
                />
              </Field>
            </>
          )}
          <div className="flex justify-between gap-3 pt-2">
            <Button disabled={step === 1} onClick={() => setStep(step - 1)}>
              {t('Plan_Back')}
            </Button>
            {step < 3 ? (
              // The key keeps React from turning this button into the last one under the pointer.
              <Button key="next" variant="primary" disabled={!ready} onClick={() => setStep(step + 1)}>
                {t('Plan_Next')}
              </Button>
            ) : (
              <Button key="create" type="submit" variant="primary" disabled={!title.trim() || create.isPending}>
                {t.count('New_Create', invited.length)}
              </Button>
            )}
          </div>
        </div>
        <aside className={cn(step === 1 && 'max-lg:hidden')}>
          <Card className="space-y-3 p-5">
            <h2 className="text-heading font-semibold wrap-anywhere">{title.trim() || t('New_YourEvent')}</h2>
            <p>
              {format.fullDay(noon(date))}
              <br />
              {toTime(from)}–{toTime(to)}
              {timeZone && ` (${timeZone})`}
              {until && (
                <span className="block text-small text-text-subtle">
                  {repeat === 'daily'
                    ? t('Ev_Daily')
                    : format.list(
                        weekdays.filter((day) => chosenDays.includes(day)).map((day) => format.weekday(day, 'short')),
                      )}
                  , {t('Ev_Until', format.dayMonth(noon(until)))}
                </span>
              )}
            </p>
            <div className="flex items-center gap-3">
              <Avatars ids={invited} />
              <span className="text-small text-text-subtle">{t.count('New_Invited', invited.length)}</span>
            </div>
            {rows.length > 0 && !timeZone && (
              <p className="text-small text-text-subtle">
                {busy.length === 0
                  ? t('New_AllFree')
                  : t(
                      'New_NotFree',
                      format.list(
                        busy
                          .slice(0, 6)
                          .map((row) => (row.userId === session.userId ? t('Plan_You') : person(row.userId).name)),
                      ) + (busy.length > 6 ? ` +${busy.length - 6}` : ''),
                    )}
              </p>
            )}
            <p className="flex gap-2 text-caption text-text-subtle">
              <Icon name="bell" className="size-4" />
              {t('New_NothingYet')}
            </p>
          </Card>
        </aside>
      </form>
    </>
  );
}
