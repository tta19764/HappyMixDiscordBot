import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { GroupDay, GroupPage, GroupWeek, PlanEventDetails, PlanVotes } from '@/api/generated';
import { useEventAnswer } from '../changes';
import { DayBar, kindColor } from '../DayBar';
import { noon } from '../format';
import { GoingButtons } from '../GoingButtons';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Bar, Button, Card, Loaded, Section, Txt } from '../ui';
import { VoteCard } from '../VoteCard';

const hour = (value: number) => `${String(value).padStart(2, '0')}:00`;

export function Plan({ group, votes }: { group: GroupPage; votes?: PlanVotes }) {
  const { queries } = useServer();
  return (
    <>
      <Loaded query={useQuery(queries.groupWeek(group.id))}>{(week) => <Week group={group} week={week} />}</Loaded>
      {votes?.open
        .filter((vote) => vote.groupId === group.id)
        .map((vote) => (
          <VoteCard key={vote.pollId} vote={vote} />
        ))}
    </>
  );
}

function Week({ group, week }: { group: GroupPage; week: GroupWeek }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [date, setDate] = useState(week.today);
  const day = week.days.find((item) => item.date === date) ?? week.days[0];
  const best = Math.max(0, ...(day?.freeByHour ?? []));
  const bestHour = day?.freeByHour.indexOf(best) ?? 0;
  const plan = (date: string, from: number) =>
    router.push({ pathname: '/new-event', params: { groupId: group.id, date, from: String(from * 60) } });
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {week.days.map((item) => {
            const most = Math.max(0, ...item.freeByHour);
            const selected = item.date === day?.date;
            return (
              <Pressable
                key={item.date}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setDate(item.date)}
                style={{
                  width: 104,
                  padding: 10,
                  gap: 6,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: selected ? colors.mint : colors.border,
                  backgroundColor: colors.surface,
                }}
              >
                <Txt size="small" bold>
                  {format.shortDate(noon(item.date))}
                </Txt>
                <Bar value={most / Math.max(1, group.memberCount)} good />
                <Txt size="caption" tone="subtle">
                  {t('Grp_FreeOf', most, group.memberCount)}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      {day && (
        <Section title={format.fullDay(noon(day.date))}>
          <Txt size="small" tone="subtle">
            {`${best > 0 ? t('Grp_MostFree', hour(bestHour), best, group.memberCount) : `${t('Board_EmptyTitle')}.`} ${t('Hours_Zone', week.timeZone)}.`}
          </Txt>
          <FreeBoard day={day} total={group.memberCount} />
          {best > 0 && <Button onPress={() => plan(day.date, bestHour)}>{t('Grp_PlanAt', hour(bestHour))}</Button>}
        </Section>
      )}
      <Txt size="heading">{t('Grp_ComingUp')}</Txt>
      {week.events.length === 0 ? (
        <Txt tone="muted">{t('Next_Empty')}</Txt>
      ) : (
        week.events.map((event) => <EventCard key={event.eventId + event.date.date} event={event} />)
      )}
      {week.best.length > 0 && (
        <Section title={t('Grp_BestTimes')}>
          {week.best.map((time) => (
            <View key={`${time.date}-${time.fromHour}`} style={{ gap: 8 }}>
              <View>
                <Txt bold>{`${format.shortDate(noon(time.date))}, ${hour(time.fromHour)}–${hour(time.toHour)}`}</Txt>
                <Txt size="small" tone="subtle">
                  {t('New_FreeAll', time.free, group.memberCount)}
                </Txt>
              </View>
              <Button onPress={() => plan(time.date, time.fromHour)}>{t('Grp_Plan')}</Button>
            </View>
          ))}
        </Section>
      )}
    </>
  );
}

function EventCard({ event }: { event: PlanEventDetails }) {
  const t = useText();
  const { format } = useServer();
  const answer = useEventAnswer();
  const { eventId, title, date } = event;
  const canceled = date.status === 'canceled';
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="link"
        style={{ gap: 6 }}
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: eventId, date: date.date } })}
      >
        <Txt bold style={{ textDecorationLine: canceled ? 'line-through' : 'none' }}>
          {title}
        </Txt>
        <Txt size="small" tone="muted">
          {`${format.day(date.start)}, ${format.time(date.start)}–${format.time(date.end)} · ${t('Ev_GoingOf', date.going, event.people.length)}`}
        </Txt>
        {canceled && <Badge tone="bad">{t('Ev_Canceled')}</Badge>}
      </Pressable>
      {event.isOrganizer ? (
        <Txt size="small" tone="subtle">
          {t('Ev_YouOrganize')}
        </Txt>
      ) : (
        event.isInvited &&
        !canceled && (
          <GoingButtons
            mine={date.mine}
            onAnswer={(going) => answer({ eventId, date: date.date, title, going, before: date.mine })}
          />
        )
      )}
    </Card>
  );
}

const legend = [
  ['free', 'Hours_Free'],
  ['maybe', 'Hours_Maybe'],
  ['doNotDisturb', 'Hours_Quiet'],
] as const;

/** Everyone's hours on one day, and how many are free each hour. */
export function FreeBoard({ day, total, most }: { day: GroupDay; total: number; most?: number }) {
  const t = useText();
  const colors = useColors();
  const { person, session } = useServer();
  // Your own hours first, then those who have some.
  const people = [...day.people].sort(
    (a, b) =>
      Number(b.userId === session.userId) - Number(a.userId === session.userId) ||
      Number(b.spans.length > 0) - Number(a.spans.length > 0),
  );
  const top = Math.max(1, total);
  return (
    <View style={{ gap: 12 }}>
      {people.slice(0, most).map(({ userId, spans }) => (
        <View key={userId} style={{ gap: 5 }}>
          <Txt size="small">{userId === session.userId ? t('You') : person(userId).name}</Txt>
          <DayBar spans={spans} />
        </View>
      ))}
      <View style={{ gap: 5 }}>
        <Txt size="small" bold>
          {t('Hours_Free')}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 1, height: 36, alignItems: 'flex-end' }}>
          {day.freeByHour.map((free, index) => (
            <View
              // biome-ignore lint/suspicious/noArrayIndexKey: the index is the hour.
              key={index}
              accessible={free > 0}
              accessibilityLabel={t('New_FreeAt', hour(index), free, total)}
              style={{
                flex: 1,
                height: `${Math.max(8, (free / top) * 100)}%`,
                borderRadius: 2,
                backgroundColor: free ? colors.mint : colors.surface2,
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[0, 6, 12, 18, 24].map((value) => (
            <Txt key={value} size="caption" tone="subtle">
              {hour(value)}
            </Txt>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {legend.map(([kind, label]) => (
          <View key={kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: kindColor(colors, kind) }} />
            <Txt size="caption" tone="subtle">
              {t(label)}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}
