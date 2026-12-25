import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  addQuietDates,
  type DayHours,
  type DayOfWeek,
  type HourSpan,
  type MyWeek,
  type PlanBoard,
  type QuietPeriod,
  removeQuietDates,
  resetMyDay,
  saveMyDay,
  saveMyWeek,
} from '@/api/generated';
import { type Brush, dayEnd, freeByHour, paint, toTime } from '@/plan/spans';
import { useChange } from '../../src/changes';
import { DayBar } from '../../src/DayBar';
import { noon } from '../../src/format';
import { DateField } from '../../src/MonthGrid';
import { TimeStepper, WeekdayPicker } from '../../src/pickers';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Button,
  Card,
  Empty,
  Icon,
  IconButton,
  Loaded,
  PersonRow,
  Screen,
  Section,
  Segments,
  Sheet,
  Toggle,
  Txt,
} from '../../src/ui';
import { MemberVoice, VoiceHours, VoiceSuggestion } from '../../src/Voice';

const kinds = { free: 'Hours_Free', maybe: 'Hours_Maybe', doNotDisturb: 'Hours_Quiet' } as const satisfies Record<
  Brush,
  TextKey
>;
const views = { days: 'Hours_ThisWeek', week: 'Hours_UsualWeek', everyone: 'Hours_Everyone' } as const;
type Shown = keyof typeof views;
const parts = [
  ['plan', 'hours'],
  ['home', 'free'],
];

export default function Hours() {
  const t = useText();
  const { queries, format } = useServer();
  const [view, setView] = useState<Shown>('days');
  const [date, setDate] = useState(() => format.dateOf(new Date()));
  const days = useQuery({ ...queries.myDays, enabled: view === 'days' });
  const week = useQuery({ ...queries.myWeek, enabled: view === 'week' });
  const board = useQuery({ ...queries.board({}, date), enabled: view === 'everyone' });
  return (
    <Screen onRefresh={{ days, week, everyone: board }[view].refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Availability')}</Txt>
      <Segments
        value={view}
        onChange={setView}
        options={(Object.keys(views) as Shown[]).map((value) => ({ value, label: t(views[value]) }))}
      />
      {view === 'days' && (
        <Loaded query={days}>
          {(data) => (
            <>
              <ThisWeek days={data.days} today={data.today} timeZone={data.timeZone} />
              <QuietDates quiet={data.quiet} today={data.today} />
            </>
          )}
        </Loaded>
      )}
      {view === 'week' && (
        <Loaded query={week}>
          {(data) => (
            <>
              <VoiceSuggestion week={data} />
              <UsualWeek week={data} />
              <VoiceHours />
            </>
          )}
        </Loaded>
      )}
      {view === 'everyone' && (
        <>
          <DateField label={t('Calendar_Date')} value={date} least={format.dateOf(new Date())} onChange={setDate} />
          <Loaded query={board}>{(data) => <Everyone board={data} />}</Loaded>
        </>
      )}
    </Screen>
  );
}

function Zone({ name }: { name: string }) {
  const t = useText();
  return (
    <Txt size="small" tone="subtle">
      {t('Hours_Zone', name)}
    </Txt>
  );
}

function ThisWeek({ days, today, timeZone }: { days: DayHours[]; today: string; timeZone: string }) {
  const t = useText();
  const { server, format } = useServer();
  const [edited, setEdited] = useState<DayHours>();
  const path = { guildId: server.id, date: edited?.date ?? '' };
  const change = useChange<HourSpan[] | null>({
    send: (spans) =>
      spans ? saveMyDay({ path, body: { spans }, throwOnError: true }) : resetMyDay({ path, throwOnError: true }),
    done: (spans) => t(spans ? 'Plan_Saved' : 'Hours_DoneReset'),
    after: () => setEdited(undefined),
    parts,
  });
  return (
    <>
      <Card style={{ paddingVertical: 4 }}>
        {days.map((day) => (
          <DayRow
            key={day.date}
            name={format.shortDate(noon(day.date))}
            note={t(day.changed ? 'Hours_Changed' : day.date === today ? 'Today' : 'Hours_AsUsual')}
            warn={day.changed}
            spans={day.spans}
            onPress={() => setEdited(day)}
          />
        ))}
      </Card>
      <Zone name={timeZone} />
      {edited && (
        <DaySheet
          key={edited.date}
          title={format.fullDay(noon(edited.date))}
          hint={t('Hours_OnlyDate')}
          spans={edited.spans}
          busy={change.isPending}
          close={() => setEdited(undefined)}
          onSave={(spans) => change.mutate(spans)}
          onReset={edited.changed ? () => change.mutate(null) : undefined}
        />
      )}
    </>
  );
}

function UsualWeek({ week }: { week: MyWeek }) {
  const t = useText();
  const { server, format } = useServer();
  const [edited, setEdited] = useState<DayOfWeek>();
  const save = useChange<{ spans: HourSpan[]; days: DayOfWeek[] }>({
    send: ({ spans, days }) =>
      saveMyWeek({
        path: { guildId: server.id },
        body: { days: week.days.map((day) => (days.includes(day.day) ? { ...day, spans } : day)) },
        throwOnError: true,
      }),
    done: () => t('Plan_Saved'),
    undo: () => {
      const { days } = week;
      return () => saveMyWeek({ path: { guildId: server.id }, body: { days }, throwOnError: true });
    },
    after: () => setEdited(undefined),
    parts,
  });
  return (
    <>
      {week.quietUntil && (
        <Card>
          <Txt size="small" tone="warn">
            {t('Quiet_Until', format.day(week.quietUntil), format.time(week.quietUntil))}
            {week.held > 0 && ` ${t.count('Quiet_Held', week.held)}`}
          </Txt>
        </Card>
      )}
      <Card style={{ paddingVertical: 4 }}>
        {week.days.map(({ day, spans }) => (
          <DayRow key={day} name={format.weekdayName(day)} spans={spans} onPress={() => setEdited(day)} />
        ))}
      </Card>
      <Zone name={week.timeZone} />
      {edited && (
        <DaySheet
          key={edited}
          title={t('Hours_Every', format.weekdayName(edited))}
          hint={t('Hours_EveryHint')}
          spans={week.days.find(({ day }) => day === edited)?.spans ?? []}
          busy={save.isPending}
          day={edited}
          close={() => setEdited(undefined)}
          onSave={(spans, others) => save.mutate({ spans, days: [edited, ...others] })}
        />
      )}
    </>
  );
}

function DayRow({
  name,
  note,
  warn,
  spans,
  onPress,
}: {
  name: string;
  note?: string;
  warn?: boolean;
  spans: HourSpan[];
  onPress: () => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const summary =
    spans.map((span) => `${format.minutes(span.from)}–${format.minutes(span.to)}`).join(', ') || t('Hours_None');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('Hours_Edit')}: ${name}, ${summary}`}
      onPress={onPress}
      style={{ paddingVertical: 12, gap: 8 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt bold style={{ flex: 1 }}>
          {name}
        </Txt>
        {note && (
          <Txt size="caption" tone={warn ? 'warn' : 'subtle'}>
            {note}
          </Txt>
        )}
        <Icon name="pencil" size={16} color={colors.subtle} />
      </View>
      <DayBar spans={spans} />
      <Txt size="small" tone="muted">
        {summary}
      </Txt>
    </Pressable>
  );
}

const step = 30;

function DaySheet({
  title,
  hint,
  spans,
  busy,
  day,
  close,
  onSave,
  onReset,
}: {
  title: string;
  hint: string;
  spans: HourSpan[];
  busy: boolean;
  /** A day of the usual week can be copied to others. */
  day?: DayOfWeek;
  close: () => void;
  onSave: (spans: HourSpan[], others: DayOfWeek[]) => void;
  onReset?: () => void;
}) {
  const t = useText();
  const [others, setOthers] = useState<DayOfWeek[]>([]);
  const [rows, setRows] = useState(() =>
    spans.flatMap((span, id) => (span.kind === 'voice' ? [] : [{ id, from: span.from, to: span.to, kind: span.kind }])),
  );
  const edit = (id: number, next: Partial<(typeof rows)[number]>) =>
    setRows((now) => now.map((row) => (row.id === id ? { ...row, ...next } : row)));
  return (
    <Sheet open close={close} title={title}>
      <Txt size="small" tone="muted">
        {rows.length === 0 ? t('Hours_NoneThisDay') : hint}
      </Txt>
      {rows.map((row) => (
        <Card key={row.id} style={{ gap: 12, padding: 12 }}>
          <TimeStepper
            label={t('Plan_From')}
            value={row.from}
            most={row.to - step}
            onChange={(from) => edit(row.id, { from })}
          />
          <TimeStepper
            label={t('Plan_To')}
            value={row.to}
            least={row.from + step}
            onChange={(to) => edit(row.id, { to })}
          />
          <Segments
            value={row.kind}
            onChange={(kind) => edit(row.id, { kind })}
            options={(Object.keys(kinds) as Brush[]).map((value) => ({ value, label: t(kinds[value]) }))}
          />
          <Button kind="quiet" icon="close" onPress={() => setRows(rows.filter((item) => item !== row))}>
            {t('Hours_Remove')}
          </Button>
        </Card>
      ))}
      {rows.length < 12 && (
        <Button
          icon="plus"
          onPress={() =>
            setRows([
              ...rows,
              { id: Math.max(-1, ...rows.map((row) => row.id)) + 1, from: 1200, to: 1380, kind: 'free' },
            ])
          }
        >
          {t('Hours_Add')}
        </Button>
      )}
      {day && (
        <View style={{ gap: 8 }}>
          <Txt size="small" bold>
            {t('Hours_CopyTo')}
          </Txt>
          <WeekdayPicker value={others} onChange={setOthers} without={day} />
          <Txt size="caption" tone="subtle">
            {t('Hours_CopyHint')}
          </Txt>
        </View>
      )}
      <Button
        kind="primary"
        busy={busy}
        // Later rows win where two overlap.
        onPress={() =>
          onSave(
            rows.reduce<HourSpan[]>((all, row) => paint(all, row.from, row.to, row.kind), []),
            others,
          )
        }
      >
        {t('Plan_Save')}
      </Button>
      {onReset && (
        <Button kind="quiet" disabled={busy} onPress={onReset}>
          {t('Hours_Reset')}
        </Button>
      )}
    </Sheet>
  );
}

/** Do not disturb for a trip or an exam week. */
function QuietDates({ quiet, today }: { quiet: QuietPeriod[]; today: string }) {
  const t = useText();
  const { server, format } = useServer();
  const path = { guildId: server.id };
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState(today);
  const [last, setLast] = useState(today);
  const [whole, setWhole] = useState(true);
  const [from, setFrom] = useState(9 * 60);
  const [to, setTo] = useState(18 * 60);
  const add = useChange({
    send: () =>
      addQuietDates({
        path,
        body: { first, last, start: whole ? null : toTime(from), end: whole ? null : toTime(to) },
        throwOnError: true,
      }),
    done: () => t('Plan_Saved'),
    after: () => setOpen(false),
    parts,
  });
  const remove = useChange<string>({
    send: (id) => removeQuietDates({ path: { ...path, id }, throwOnError: true }),
    done: () => t('Quiet_Removed'),
    parts,
  });
  const at = (value: string) => `${format.shortDate(value)}, ${format.time(value)}`;
  // On several days the hours may end earlier in the day than they start.
  const wrong = last < first || (!whole && first === last && to <= from);
  return (
    <Section title={t('Quiet_Title')}>
      <Txt size="small" tone="subtle">
        {t('Quiet_Hint')}
      </Txt>
      {quiet.map((period) => (
        <View key={period.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt style={{ flex: 1 }}>{`${at(period.start)} – ${at(period.end)}`}</Txt>
          <IconButton
            icon="close"
            label={`${t('Hours_Remove')}: ${at(period.start)}`}
            onPress={() => !remove.isPending && remove.mutate(period.id)}
          />
        </View>
      ))}
      <Button icon="plus" onPress={() => setOpen(true)}>
        {t('Quiet_Add')}
      </Button>
      <Sheet open={open} close={() => setOpen(false)} title={t('Quiet_Title')}>
        <DateField
          label={t('Quiet_First')}
          value={first}
          least={today}
          onChange={(date) => {
            setFirst(date);
            if (date > last) setLast(date);
          }}
        />
        <DateField label={t('Quiet_Last')} value={last} least={first} onChange={setLast} />
        <Toggle label={t('Quiet_Whole')} value={whole} onChange={setWhole} />
        {!whole && (
          <>
            <TimeStepper label={t('Plan_From')} value={from} most={dayEnd - step} onChange={setFrom} />
            <TimeStepper label={t('Plan_To')} value={to} most={dayEnd - step} onChange={setTo} />
          </>
        )}
        <Button kind="primary" busy={add.isPending} disabled={wrong} onPress={() => add.mutate()}>
          {t('Quiet_Add')}
        </Button>
      </Sheet>
    </Section>
  );
}

/** When everyone on the server is free on a day. */
function Everyone({ board }: { board: PlanBoard }) {
  const t = useText();
  const { session, person, format } = useServer();
  const [member, setMember] = useState<string>();
  const shown = board.rows
    .filter((row) => row.spans.length > 0)
    .sort(
      (a, b) =>
        Number(b.userId === session.userId) - Number(a.userId === session.userId) ||
        person(a.userId).name.localeCompare(person(b.userId).name),
    );
  const past = board.date === board.today ? format.hourNow() : -1;
  const left = freeByHour(board.rows).map((count, hour) => (hour > past ? count : 0));
  const most = Math.max(...left);
  const best = left.indexOf(most);
  const quiet = board.rows.length - shown.length;
  if (shown.length === 0) return <Empty title={t('Board_EmptyTitle')} body={t('Board_EmptyBody')} />;
  return (
    <>
      <Section title={most > 0 ? t('Board_Best', format.minutes(best * 60), most) : t('Board_NobodyLeft')}>
        {most > 0 && (
          <Button
            kind="primary"
            onPress={() =>
              router.push({ pathname: '/new-event', params: { date: board.date, from: String(best * 60) } })
            }
          >
            {t('Board_Plan', format.minutes(best * 60))}
          </Button>
        )}
        {shown.map((row) => (
          <View key={row.userId} style={{ gap: 6 }}>
            <PersonRow
              id={row.userId}
              note={row.spans.map((span) => `${format.minutes(span.from)}–${format.minutes(span.to)}`).join(', ')}
            >
              <IconButton
                icon="voice"
                label={t('Voice_TitleOf', person(row.userId).name)}
                onPress={() => setMember(row.userId)}
              />
            </PersonRow>
            <DayBar spans={row.spans} />
          </View>
        ))}
      </Section>
      {quiet > 0 && (
        <Txt size="small" tone="subtle">
          {t.count('Board_NoHours', quiet)}
        </Txt>
      )}
      <Zone name={board.timeZone} />
      {member && <MemberVoice memberId={member} close={() => setMember(undefined)} />}
    </>
  );
}
