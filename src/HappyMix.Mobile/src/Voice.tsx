import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  acceptVoiceSuggestion,
  addWorkHours,
  type DayOfWeek,
  dismissVoiceSuggestion,
  type MyWeek,
  removeWorkHours,
  saveMyWeek,
  type VoiceMap,
} from '@/api/generated';
import { weekdays } from '@/lib/dates';
import { dayEnd, toTime } from '@/plan/spans';
import { coveredDays, groupWork, type WorkGroup } from '@/plan/work';
import { useChange } from './changes';
import { Select, TimeStepper, WeekdayPicker } from './pickers';
import { useServer, useText } from './server';
import { useColors } from './theme';
import { Button, Card, IconButton, Loaded, Section, Sheet, Txt } from './ui';

const parts = [
  ['plan', 'voice'],
  ['plan', 'hours'],
  ['home', 'free'],
];

/** Average time in voice for every hour of the week, brighter for more; usual hours are underlined. */
function HeatMap({ map }: { map: VoiceMap }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [at, setAt] = useState<{ day: DayOfWeek; hour: number; minutes: number }>();
  const [width, setWidth] = useState(0);
  const names = 34;
  return (
    <View style={{ gap: 8 }}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width - names)}>
        {map.days.map(({ day, minutes, usual }) => {
          const hours = usual.flatMap((on, hour) => (on ? [format.minutes(hour * 60)] : []));
          return (
            <View key={day} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 1 }}>
              <Txt size="caption" tone="muted" style={{ width: names }}>
                {format.weekdayName(day, true)}
              </Txt>
              {/* One press area for the whole day: single hours are too narrow for a finger. */}
              <Pressable
                accessibilityLabel={`${format.weekdayName(day)}: ${
                  hours.length > 0 ? t('Voice_UsualAt', hours.join(', ')) : t('Voice_NoUsual')
                }`}
                onPress={(event) => {
                  const hour = Math.min(23, Math.max(0, Math.floor((event.nativeEvent.locationX / width) * 24)));
                  setAt({ day, hour, minutes: minutes[hour] ?? 0 });
                }}
                style={{ flex: 1, height: 28, flexDirection: 'row', gap: 1 }}
              >
                {minutes.map((value, hour) => (
                  <View
                    // biome-ignore lint/suspicious/noArrayIndexKey: the index is the hour.
                    key={hour}
                    pointerEvents="none"
                    style={{
                      flex: 1,
                      borderRadius: 2,
                      overflow: 'hidden',
                      backgroundColor: colors.surface2,
                      borderBottomWidth: usual[hour] ? 3 : 0,
                      borderColor: at?.day === day && at.hour === hour ? colors.warn : colors.text,
                    }}
                  >
                    <View style={{ flex: 1, backgroundColor: colors.sky, opacity: Math.min(1, value / 60) }} />
                  </View>
                ))}
              </Pressable>
            </View>
          );
        })}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: names }}>
          {[0, 6, 12, 18, 24].map((hour) => (
            <Txt key={hour} size="caption" tone="subtle">
              {hour}
            </Txt>
          ))}
        </View>
      </View>
      <Txt size="small" tone="muted">
        {at
          ? t(
              'Voice_At',
              format.weekdayName(at.day),
              `${format.minutes(at.hour * 60)}–${format.minutes(at.hour * 60 + 60)}`,
              at.minutes,
            )
          : t('Voice_Point')}
      </Txt>
    </View>
  );
}

/** What the map is made of, and who sees it. */
function About({ map }: { map: VoiceMap }) {
  const t = useText();
  const seenBy = map.steady ? 'Voice_Steady' : map.isOwner ? 'Voice_NotSteady' : 'Voice_NotSteadyOther';
  return (
    <Txt size="small" tone="subtle">
      {map.hasData
        ? `${t('Voice_Collected', map.daysCollected, map.hoursCollected)} ${t(seenBy)}`
        : t('Voice_NotEnough', map.daysNeeded, map.hoursNeeded, map.daysCollected, map.hoursCollected)}
    </Txt>
  );
}

/** The voice map under the usual week, so that the two can be compared. Administrators can look at anyone's. */
export function VoiceHours() {
  const t = useText();
  const { server, session, queries, person } = useServer();
  const { data: people } = useQuery(queries.people);
  const [member, setMember] = useState('');
  const mine = useQuery(queries.voiceMap());
  const shown = useQuery(queries.voiceMap(member || undefined));
  const others = [...(people?.values() ?? [])]
    .filter((other) => other.id !== session.userId)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Section title={member ? t('Voice_TitleOf', person(member).name) : t('Voice_Title')}>
        {server.administrator && (
          <View style={{ flexDirection: 'row' }}>
            <Select
              label={t('Voice_Whose')}
              value={member}
              onChange={setMember}
              options={[
                { value: '', label: t('Voice_Mine') },
                ...others.map((other) => ({ value: other.id, label: other.name })),
              ]}
            />
          </View>
        )}
        <Loaded query={shown}>
          {(map) => (
            <>
              <About map={map} />
              <HeatMap map={map} />
            </>
          )}
        </Loaded>
      </Section>
      {mine.data && <WorkHours map={mine.data} />}
    </>
  );
}

/** Offers to take the usual week from the hours in voice. */
export function VoiceSuggestion({ week }: { week: MyWeek }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const { data: map } = useQuery(queries.voiceMap());
  const path = { guildId: server.id };
  const accept = useChange({
    send: () => acceptVoiceSuggestion({ path, throwOnError: true }),
    done: () => t('Voice_DoneAccept'),
    undo: () => () => saveMyWeek({ path, body: { days: week.days }, throwOnError: true }),
    parts,
  });
  const dismiss = useChange({ send: () => dismissVoiceSuggestion({ path, throwOnError: true }), parts });
  if (!map || map.suggested.length === 0) return null;
  const busy = accept.isPending || dismiss.isPending;
  return (
    <Card style={{ gap: 10 }}>
      <Txt bold>{t('Voice_SuggestTitle')}</Txt>
      <Txt size="small" tone="muted">
        {`${map.suggested.map((range) => `${format.weekdayName(range.day, true)} ${range.start}–${range.end}`).join(', ')}. ${t('Voice_SuggestBody')}`}
      </Txt>
      <Button kind="primary" disabled={busy} onPress={() => accept.mutate()}>
        {t('Voice_Accept')}
      </Button>
      <Button disabled={busy} onPress={() => dismiss.mutate()}>
        {t('Voice_NotNow')}
      </Button>
    </Card>
  );
}

/** Someone's voice map. The server shows it once it is steady; the reason comes from there otherwise. */
export function MemberVoice({ memberId, close }: { memberId: string; close: () => void }) {
  const t = useText();
  const { session, queries, person } = useServer();
  const query = useQuery({ ...queries.voiceMap(memberId), retry: false });
  return (
    <Sheet
      open
      close={close}
      title={memberId === session.userId ? t('Voice_Title') : t('Voice_TitleOf', person(memberId).name)}
    >
      <Loaded query={query}>
        {(map) => (
          <>
            <About map={map} />
            {map.hasData && <HeatMap map={map} />}
            {map.hasData && (
              <Txt size="small" tone="subtle">
                {t('Voice_Privacy')}
              </Txt>
            )}
          </>
        )}
      </Loaded>
    </Sheet>
  );
}

/** "I work while in voice": the same hours of several days are one row, whose days switch on and off. */
function WorkHours({ map }: { map: VoiceMap }) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id };
  const [adding, setAdding] = useState(false);
  const put = ({ start, end }: Pick<WorkGroup, 'start' | 'end'>, days: DayOfWeek[]) =>
    addWorkHours({ path, body: { days, start, end }, throwOnError: true });
  const add = useChange<{ group: WorkGroup; days: DayOfWeek[] }>({
    send: ({ group, days }) => put(group, days),
    parts,
  });
  const remove = useChange<{ group: WorkGroup; days: DayOfWeek[] }>({
    send: ({ group, days }) =>
      Promise.all(
        days.flatMap((day) =>
          (group.ids[day] ?? []).map((id) => removeWorkHours({ path: { ...path, id }, throwOnError: true })),
        ),
      ),
    done: () => t('Work_Removed'),
    undo:
      ({ group, days }) =>
      () =>
        put(group, days),
    parts,
  });
  const busy = add.isPending || remove.isPending;
  return (
    <Section title={t('Work_Title')}>
      <Txt size="small" tone="subtle">
        {t('Work_Hint')}
      </Txt>
      {groupWork(map.workHours).map((group) => {
        const time = `${group.start}–${group.end}`;
        return (
          <View key={time} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Txt bold style={{ flex: 1 }}>
                {time}
              </Txt>
              <IconButton
                icon="close"
                label={`${t('Hours_Remove')}: ${time}`}
                onPress={() => !busy && remove.mutate({ group, days: group.days })}
              />
            </View>
            <WeekdayPicker
              value={group.days}
              onChange={(next) => {
                if (busy) return;
                const off = group.days.filter((day) => !next.includes(day));
                if (off.length > 0) remove.mutate({ group, days: off });
                else add.mutate({ group, days: next.filter((day) => !group.days.includes(day)) });
              }}
            />
          </View>
        );
      })}
      <Button icon="plus" onPress={() => setAdding(true)}>
        {t('Work_Add')}
      </Button>
      {adding && <AddWorkHours map={map} close={() => setAdding(false)} />}
    </Section>
  );
}

const step = 30;

function AddWorkHours({ map, close }: { map: VoiceMap; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [start, setStart] = useState(9 * 60);
  const [end, setEnd] = useState(18 * 60);
  const [days, setDays] = useState<DayOfWeek[]>(weekdays.slice(0, 5));
  const same = start === end;
  // Days that have these hours already aren't sent again.
  const covered = same ? [] : coveredDays(map.workHours, start, end);
  const chosen = days.filter((day) => !covered.includes(day));
  const add = useChange({
    send: () =>
      addWorkHours({
        path: { guildId: server.id },
        body: { days: chosen, start: toTime(start), end: toTime(end) },
        throwOnError: true,
      }),
    done: () => t('Plan_Saved'),
    after: close,
    parts,
  });
  return (
    <Sheet open close={close} title={t('Work_Add')}>
      <TimeStepper label={t('Plan_From')} value={start} most={dayEnd - step} onChange={setStart} />
      <TimeStepper label={t('Plan_To')} value={end} most={dayEnd - step} onChange={setEnd} />
      <WeekdayPicker value={chosen} onChange={setDays} />
      {covered.length > 0 && (
        <Txt size="small" tone="subtle">
          {t('Work_Covered')}
        </Txt>
      )}
      <Button kind="primary" busy={add.isPending} disabled={chosen.length === 0 || same} onPress={() => add.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}
