import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  cancelEventDate,
  cancelEventSeries,
  confirmEventDate,
  confirmEventSeries,
  type PlanEventDetails,
} from '@/api/generated';
import { useChange, useEventAnswer } from '../../../src/changes';
import { GoingButtons } from '../../../src/GoingButtons';
import { useServer, useText } from '../../../src/server';
import type { TextKey } from '../../../src/text';
import { useColors } from '../../../src/theme';
import { Badge, Button, Card, Icon, Loaded, Picture, Screen, Sheet, type Tone, Txt } from '../../../src/ui';

const statuses = {
  pending: ['Ev_NotConfirmed', 'plain'],
  confirmed: ['Ev_Confirmed', 'good'],
  canceled: ['Ev_Canceled', 'bad'],
} as const satisfies Record<PlanEventDetails['date']['status'], [TextKey, Tone]>;

export default function Event() {
  const t = useText();
  const { queries } = useServer();
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const query = useQuery({
    ...queries.event(id, date),
    // Another date of the same event keeps the screen in place while it loads.
    placeholderData: (old) => (old?.eventId === id ? old : undefined),
  });
  return (
    <Screen onRefresh={query.refetch}>
      <Button
        kind="quiet"
        icon="previous"
        style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/events'))}
      >
        {t('Plan_Back')}
      </Button>
      <Loaded query={query}>{(event) => <Details event={event} />}</Loaded>
    </Screen>
  );
}

function Details({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { person, format, session } = useServer();
  const answer = useEventAnswer();
  const { eventId, title, date } = event;
  const [badge, tone] = statuses[date.status];
  const open = date.status !== 'canceled' && Date.parse(date.end) > Date.now();
  const send = (going: boolean, allDates = false) =>
    answer({ eventId, date: date.date, title, going, before: date.mine, allDates });
  const lists: [TextKey, Tone, boolean | null][] = [
    ['Ev_Going', 'good', true],
    ['Ev_NoAnswer', 'plain', null],
    ['Ev_Cant', 'bad', false],
  ];
  return (
    <>
      <View style={{ gap: 8 }}>
        <Badge tone={tone}>{t(badge)}</Badge>
        <Txt size="title">{title}</Txt>
        <Txt tone="muted">{`${format.fullDay(date.start)}, ${format.time(date.start)}–${format.time(date.end)}`}</Txt>
        <Txt size="small" tone="muted">
          {[
            event.groupName && `${event.groupName}.`,
            event.isOrganizer ? t('Ev_ByYou') : t('Ev_By', person(event.organizerId).name),
          ]
            .filter(Boolean)
            .join(' ')}
        </Txt>
      </View>
      {event.isInvited && !event.isOrganizer && open && (
        <Card style={{ gap: 12 }}>
          <Txt bold>{t(date.mine === null ? 'Ev_AreYouComing' : date.mine ? 'Ev_YoureGoing' : 'Ev_YouCant')}</Txt>
          <GoingButtons mine={date.mine} onAnswer={send} />
          {event.recurrence !== 'once' && (
            <>
              <Button kind="quiet" onPress={() => send(true, true)}>
                {t('Ev_GoingAll')}
              </Button>
              <Button kind="quiet" onPress={() => send(false, true)}>
                {t('Ev_CantAll')}
              </Button>
            </>
          )}
        </Card>
      )}
      {event.isOrganizer && open && <Organizer event={event} />}
      {event.description && <Txt>{event.description}</Txt>}
      {event.dates.length > 1 && <Dates event={event} />}
      {lists.map(([label, listTone, value]) => {
        const people = event.people.filter((item) => item.answer === value);
        return (
          people.length > 0 && (
            <View key={label} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Txt bold>{t(label)}</Txt>
                <Badge tone={listTone}>{people.length}</Badge>
              </View>
              {people.map(({ userId }) => (
                <View key={userId} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Picture id={userId} name={person(userId).name} url={person(userId).avatarUrl} />
                  <Txt lines={1} style={{ flex: 1 }}>
                    {`${person(userId).name}${userId === session.userId ? ` (${t('Plan_You')})` : ''}`}
                  </Txt>
                </View>
              ))}
            </View>
          )
        );
      })}
    </>
  );
}

function Dates({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [all, setAll] = useState(false);
  return (
    <Card style={{ gap: 4 }}>
      <Txt bold>{t('Ev_Dates')}</Txt>
      {(all ? event.dates : event.dates.slice(0, 5)).map((item) => (
        <Pressable
          key={item.date}
          accessibilityRole="link"
          onPress={() => router.setParams({ date: item.date })}
          style={{ flexDirection: 'row', minHeight: 46, alignItems: 'center', gap: 8 }}
        >
          <Txt
            bold={item.date === event.date.date}
            style={{ flex: 1, textDecorationLine: item.status === 'canceled' ? 'line-through' : 'none' }}
          >
            {format.shortDate(item.start)}
          </Txt>
          {item.mine && !event.isOrganizer && <Icon name="check" size={16} color={colors.mint} />}
          <Txt size="small" tone="subtle">
            {item.status === 'canceled' ? t('Ev_Canceled') : t.count('Next_PeopleGoing', item.going)}
          </Txt>
        </Pressable>
      ))}
      {event.dates.length > 5 && !all && (
        <Button kind="quiet" onPress={() => setAll(true)}>
          {t('Ev_AllDates', event.dates.length)}
        </Button>
      )}
    </Card>
  );
}

const planParts = [['plan'], ['home']];

function Organizer({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { server } = useServer();
  const [canceling, setCanceling] = useState(false);
  const { eventId, date } = event;
  const path = { guildId: server.id, eventId };
  const repeats = event.recurrence !== 'once';
  const pending = event.dates.filter((item) => item.status === 'pending').length;
  const confirm = useChange<boolean>({
    send: (all) =>
      all
        ? confirmEventSeries({ path, throwOnError: true })
        : confirmEventDate({ path: { ...path, date: date.date }, throwOnError: true }),
    done: (all) => t(all ? 'Ev_DoneConfirmAll' : 'Ev_DoneConfirm'),
    parts: planParts,
  });
  const cancel = useChange<boolean>({
    send: (all) =>
      all
        ? cancelEventSeries({ path, throwOnError: true })
        : cancelEventDate({ path: { ...path, date: date.date }, throwOnError: true }),
    done: (all) => t(all ? 'Ev_DoneCancelAll' : 'Ev_DoneCancel'),
    parts: planParts,
  });
  const sendCancel = (all: boolean) => cancel.mutate(all, { onSuccess: () => setCanceling(false) });
  return (
    <Card style={{ gap: 12 }}>
      <Txt bold>{t('Ev_YouOrganizeThis')}</Txt>
      <Txt size="small" tone="muted">
        {t(date.status === 'pending' ? 'Ev_ConfirmHint' : 'Ev_ConfirmedHint')}
      </Txt>
      {date.status === 'pending' && (
        <Button kind="primary" busy={confirm.isPending} onPress={() => confirm.mutate(false)}>
          {t('Ev_Confirm', date.going, event.people.length)}
        </Button>
      )}
      {repeats && pending > 1 && (
        <Button disabled={confirm.isPending} onPress={() => confirm.mutate(true)}>
          {t('Ev_ConfirmAll', pending)}
        </Button>
      )}
      <Button kind="danger" onPress={() => setCanceling(true)}>
        {t(repeats ? 'Ev_CancelDateMore' : 'Ev_CancelMore')}
      </Button>
      <Sheet
        open={canceling}
        close={() => setCanceling(false)}
        title={t(repeats ? 'Ev_CancelDateTitle' : 'Ev_CancelTitle')}
      >
        <Txt tone="muted">{t(repeats ? 'Ev_CancelDateBody' : 'Ev_CancelBody')}</Txt>
        <Button kind="danger" busy={cancel.isPending} onPress={() => sendCancel(false)}>
          {t(repeats ? 'Ev_CancelDate' : 'Ev_Cancel')}
        </Button>
        {repeats && (
          <Button kind="danger" disabled={cancel.isPending} onPress={() => sendCancel(true)}>
            {t('Ev_CancelAll')}
          </Button>
        )}
        <Button onPress={() => setCanceling(false)}>{t('Ev_Keep')}</Button>
      </Sheet>
    </Card>
  );
}
