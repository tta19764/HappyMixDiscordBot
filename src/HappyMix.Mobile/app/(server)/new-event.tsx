import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { createEvent, type DayOfWeek, type EventRecurrence } from '@/api/generated';
import { addDays } from '@/lib/dates';
import { dayEnd, freeByHour, isFreeAll, toTime } from '@/plan/spans';
import { useChange } from '../../src/changes';
import { noon, weekdays } from '../../src/format';
import { DateField } from '../../src/MonthGrid';
import { Choice, HourPicker, PeoplePicker, TimeStepper, WeekdayPicker } from '../../src/pickers';
import { useServer, useText } from '../../src/server';
import {
  Avatars,
  BackButton,
  Badge,
  Button,
  Input,
  Loaded,
  Screen,
  Section,
  Segments,
  Stepper,
  Txt,
} from '../../src/ui';

const weekdayOf = (date: string) => weekdays[(noon(date).getUTCDay() + 6) % 7] as DayOfWeek;
const maxPeople = 50;

/** A new event: who, when (with everyone's free hours in view) and what. */
export default function NewEvent() {
  const t = useText();
  const { server, session, queries, person, format } = useServer();
  const start = useLocalSearchParams<{ groupId?: string; date?: string; from?: string }>();
  const today = format.dateOf(new Date());
  const [requestId] = useState(randomUUID);
  const [kind, setKind] = useState<'group' | 'people'>();
  const [groupId, setGroupId] = useState(start.groupId);
  const [people, setPeople] = useState<string[]>([]);
  const [date, setDate] = useState(start.date && start.date >= today ? start.date : today);
  const [from, setFrom] = useState(start.from ? Number(start.from) : 20 * 60);
  const [length, setLength] = useState(120);
  const [repeat, setRepeat] = useState<EventRecurrence>('once');
  const [days, setDays] = useState<DayOfWeek[]>();
  const [weeks, setWeeks] = useState(4);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const groups = useQuery(queries.eventGroups);
  const byGroup = (kind ?? (groups.data?.length === 0 ? 'people' : 'group')) === 'group';
  const group = groups.data?.find((item) => item.id === groupId);
  const invited = (byGroup ? (group?.memberIds ?? []) : people).filter((id) => id !== session.userId);
  const ready = byGroup ? group !== undefined : people.length > 0;
  const chosenDays = days ?? [weekdayOf(date)];
  const until = repeat === 'once' ? null : addDays(date, weeks * 7 - 1);
  const to = from + length;

  const board = useQuery({ ...queries.board(byGroup ? { groupId } : { people }, date), enabled: ready });
  const rows = ready ? (board.data?.rows ?? []) : [];
  // The board has one day, so a time after midnight is compared up to midnight.
  const busy = rows.filter((row) => !isFreeAll(row, from, Math.min(to, dayEnd)));

  const create = useChange({
    send: async () =>
      (
        await createEvent({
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
            timeZone: null,
            recurrence: repeat,
            weekdays: repeat === 'weekly' ? chosenDays : null,
            until,
          },
          throwOnError: true,
        })
      ).data,
    done: () => t.count('New_Done', invited.length),
    after: (_, { eventId }) => router.replace({ pathname: '/event/[id]', params: { id: eventId } }),
    parts: [['plan'], ['home'], ['groups']],
  });

  return (
    <Screen>
      <BackButton to="/events" />
      <Txt size="title">{t('Action_NewEvent')}</Txt>
      <Section title={t('New_WhoTitle')}>
        <Loaded query={groups}>
          {(list) => (
            <>
              <Segments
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
                <Txt tone="muted">{t('New_NoGroups')}</Txt>
              ) : (
                list.map((item) => (
                  <Choice
                    key={item.id}
                    label={item.name}
                    hint={t.count('Members', item.members)}
                    selected={groupId === item.id}
                    after={<Avatars ids={item.memberIds ?? []} most={3} />}
                    onPress={() => setGroupId(item.id)}
                  />
                ))
              )}
            </>
          )}
        </Loaded>
      </Section>
      <Section title={t('New_WhenTitle')}>
        <DateField label={t('Calendar_Date')} value={date} least={today} onChange={setDate} />
        {rows.length > 0 && (
          <Txt size="small" bold>
            {t('New_FreeTitle')}
          </Txt>
        )}
        <HourPicker
          counts={freeByHour(rows)}
          total={rows.length}
          from={from}
          to={to}
          onPick={(hour) => setFrom(hour * 60)}
        />
        <TimeStepper label={t('Plan_From')} value={from} most={dayEnd - 30} onChange={setFrom} />
        <Stepper
          label={t('Plan_To')}
          shown={format.minutes(to % dayEnd)}
          less={length > 30 ? () => setLength(length - 30) : undefined}
          more={length < dayEnd - 30 ? () => setLength(length + 30) : undefined}
        />
        {to >= dayEnd && (
          <Txt size="small" tone="subtle">
            {t('New_NextDay')}
          </Txt>
        )}
        {rows.length > 0 && (
          <>
            <Badge tone={busy.length === 0 ? 'good' : 'warn'}>
              {t('New_FreeAll', rows.length - busy.length, rows.length)}
            </Badge>
            {busy.length > 0 && (
              <Txt size="small" tone="muted">
                {t(
                  'New_NotFree',
                  busy
                    .slice(0, 6)
                    .map((row) => (row.userId === session.userId ? t('Plan_You') : person(row.userId).name))
                    .join(', ') + (busy.length > 6 ? ` +${busy.length - 6}` : ''),
                )}
              </Txt>
            )}
          </>
        )}
        <Txt size="small" bold>
          {t('New_Repeat')}
        </Txt>
        <Segments
          value={repeat}
          onChange={setRepeat}
          options={[
            { value: 'once', label: t('New_Once') },
            { value: 'daily', label: t('Ev_Daily') },
            { value: 'weekly', label: t('Ev_Weekly') },
          ]}
        />
        {repeat === 'weekly' && (
          <WeekdayPicker value={chosenDays} onChange={(next) => next.length > 0 && setDays(next)} />
        )}
        {until && (
          <>
            <Segments
              value={String(weeks)}
              onChange={(value) => setWeeks(Number(value))}
              options={[2, 4, 8, 12].map((count) => ({
                value: String(count),
                label: t.count('New_ForWeeks', count),
              }))}
            />
            <Txt size="small" tone="subtle">
              {t('Ev_Until', format.dayMonth(noon(until)))}
            </Txt>
          </>
        )}
      </Section>
      <Section title={t('New_WhatTitle')}>
        <Input
          label={t('New_Title')}
          value={title}
          onChangeText={setTitle}
          maxLength={80}
          placeholder={t('New_TitleExample')}
          autoCorrect
        />
        <Input
          label={t('New_Description')}
          hint={t('New_Optional')}
          value={description}
          onChangeText={setDescription}
          maxLength={1000}
          multiline
          autoCorrect
          style={{ minHeight: 96 }}
        />
      </Section>
      <Txt size="small" tone="subtle">
        {t('New_NothingYet')}
      </Txt>
      <Button kind="primary" busy={create.isPending} disabled={!ready || !title.trim()} onPress={() => create.mutate()}>
        {t.count('New_Create', invited.length)}
      </Button>
    </Screen>
  );
}
