import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import {
  addQuietDates,
  type DayHours,
  type HourSpan,
  type MyDays,
  type MyWeek,
  type PlanBoard,
  type QuietPeriod,
  removeQuietDates,
  resetMyDay,
  saveMyDay,
  saveMyWeek,
  type WeekdayHours,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { CopyDaySheet } from './CopyDaySheet';
import { DayRow, DayScale, kindNames, Legend, Swatch } from './DayRow';
import { DaySheet, type EditedDay } from './DaySheet';
import { Check, DayStrip, Empty, Field, inputClass, Loaded, PlanFrame, Segments, useChange } from './parts';
import { type Brush, freeByHour } from './spans';
import { MemberVoiceSheet, VoiceCard, VoiceSuggestion } from './VoiceCard';

const views = { week: 'Hours_UsualWeek', days: 'Hours_ThisWeek', everyone: 'Hours_Everyone' } as const;
type View = keyof typeof views;
const brushes = ['free', 'maybe', 'doNotDisturb', 'erase'] as const;

export function AvailabilityPage({ view: asked }: { view?: View | undefined }) {
  const t = useText();
  const { queries } = useServer();
  const [view, setView] = useState<View>(asked ?? 'week');
  const [brush, setBrush] = useState<(typeof brushes)[number]>('free');
  const paintWith: Brush | null = brush === 'erase' ? null : brush;
  const week = useQuery({ ...queries.myWeek, enabled: view === 'week' });
  const days = useQuery({ ...queries.myDays, enabled: view === 'days' });
  return (
    <PlanFrame>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={view}
          onChange={setView}
          options={(Object.keys(views) as View[]).map((value) => ({ value, label: t(views[value]) }))}
        />
        {view !== 'everyone' && (
          <Segments
            label={t('Hours_Brush')}
            value={brush}
            onChange={setBrush}
            className="ml-auto max-md:hidden"
            options={brushes.map((value) => ({
              value,
              label:
                value === 'erase' ? (
                  t('Hours_Erase')
                ) : (
                  <>
                    <Swatch kind={value} />
                    {t(kindNames[value])}
                  </>
                ),
            }))}
          />
        )}
      </div>
      {view === 'week' && (
        <Loaded query={week} skeleton="h-80">
          {(data) => <UsualWeek week={data} brush={paintWith} />}
        </Loaded>
      )}
      {view === 'days' && (
        <Loaded query={days} skeleton="h-80">
          {(data) => <ThisWeek data={data} brush={paintWith} />}
        </Loaded>
      )}
      {view === 'everyone' && <Everyone />}
    </PlanFrame>
  );
}

const edited = (name: string, short: string, note: ReactNode, onClick: () => void) => (
  <button type="button" onClick={onClick} className="min-w-0 rounded-control text-left hover:underline">
    <span className="block truncate font-medium max-md:hidden">{name}</span>
    <span className="block truncate font-medium md:hidden">{short}</span>
    <span className="block truncate text-caption text-text-subtle">{note}</span>
  </button>
);

const Pencil = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <IconButton label={label} onClick={onClick} className="max-md:border-transparent">
    <Icon name="pencil" />
  </IconButton>
);

/** The sheet keeps its day while it slides away. */
function useDaySheet() {
  const [day, setDay] = useState<EditedDay & { key: string }>();
  const [open, setOpen] = useState(false);
  return {
    day,
    open,
    edit: (next: EditedDay & { key: string }) => {
      setDay(next);
      setOpen(true);
    },
    close: () => setOpen(false),
  };
}

function UsualWeek({ week, brush }: { week: MyWeek; brush: Brush | null }) {
  const t = useText();
  const cache = useQueryClient();
  const { server, queries, format } = useServer();
  const sheet = useDaySheet();
  const [copied, setCopied] = useState<WeekdayHours & { turn: number }>();
  const [copying, setCopying] = useState(false);
  const { queryKey } = queries.myWeek;
  const { mutate } = useMutation({
    scope: { id: 'week' },
    mutationKey: ['week'],
    mutationFn: async ({ days }: { days: WeekdayHours[]; before?: WeekdayHours[] }) =>
      (await saveMyWeek({ path: { guildId: server.id }, body: { days }, throwOnError: true })).data,
    onMutate: async ({ days }) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, (old) => old && { ...old, days });
    },
    onError: (error) => {
      toast.error(error.message || t('Error_Save'));
      void cache.invalidateQueries({ queryKey });
    },
    onSuccess: (saved, { before }) => {
      // An older answer must not cover what was painted after it.
      if (cache.isMutating({ mutationKey: ['week'] }) <= 1) cache.setQueryData(queryKey, saved);
      if (before)
        toast.success(t('Plan_Saved'), {
          id: 'hours',
          action: { label: t('Undo'), onClick: () => mutate({ days: before }) },
        });
    },
    onSettled: () => {
      for (const part of [
        ['plan', 'hours', 'days'],
        ['plan', 'hours', 'board'],
        ['home', 'free'],
      ])
        void cache.invalidateQueries({ queryKey: [...queries.key, ...part] });
    },
  });
  const save = (changed: ReadonlyMap<string, HourSpan[]>) =>
    mutate({
      days: week.days.map((day) => ({ ...day, spans: changed.get(day.day) ?? day.spans })),
      before: week.days,
    });
  const summary = (spans: HourSpan[]) =>
    spans
      .filter((span) => span.kind !== 'doNotDisturb')
      .map((span) => `${format.clock(span.from / 60)}–${format.clock(span.to / 60)}`)
      .join(', ') || t('Hours_None');
  return (
    <>
      <VoiceSuggestion week={week} />
      {week.quietUntil && (
        <p className="mb-4 rounded-card bg-warn-tint px-4 py-3 text-small text-warn">
          {t('Quiet_Until', format.day(week.quietUntil), format.time(week.quietUntil))}
          {week.held > 0 && ` ${t.count('Quiet_Held', week.held)}`}
        </p>
      )}
      <Card className="p-4 md:p-5">
        {week.days.map(({ day, spans }) => {
          const name = format.weekday(day);
          const edit = () =>
            sheet.edit({
              key: day,
              title: t('Hours_Every', name),
              description: t('Hours_EveryHint'),
              spans,
            });
          return (
            <DayRow
              key={day}
              label={edited(name, format.weekday(day, 'short'), summary(spans), edit)}
              spans={spans}
              brush={brush}
              onPaint={(next) => save(new Map([[day, next]]))}
              action={
                <>
                  <Pencil label={`${t('Hours_Edit')}: ${name}`} onClick={edit} />
                  <IconButton
                    label={spans.length > 0 ? t('Hours_CopyTitle', name) : t('Hours_CopyEmpty')}
                    disabled={spans.length === 0}
                    onClick={() => {
                      setCopied({ day, spans, turn: (copied?.turn ?? 0) + 1 });
                      setCopying(true);
                    }}
                    className="max-md:border-transparent"
                  >
                    <Icon name="copy" />
                  </IconButton>
                </>
              }
            />
          );
        })}
        <DayScale actions />
        <Legend kinds={['free', 'maybe', 'doNotDisturb']}>
          <span>{t('Hours_Zone', week.timeZone)}</span>
          <span className="max-md:hidden">{t('Hours_PaintHint')}</span>
        </Legend>
      </Card>
      <div className="mt-4">
        <VoiceCard />
      </div>
      {sheet.day && (
        <DaySheet
          key={sheet.day.key + JSON.stringify(sheet.day.spans)}
          day={sheet.day}
          open={sheet.open}
          close={sheet.close}
          onSave={(spans) => save(new Map([[sheet.day?.key ?? '', spans]]))}
        />
      )}
      {copied && (
        <CopyDaySheet
          key={copied.turn}
          {...copied}
          open={copying}
          close={() => setCopying(false)}
          onCopy={(days) => save(new Map(days.map((day) => [day, copied.spans] as const)))}
        />
      )}
    </>
  );
}

function ThisWeek({ data, brush }: { data: MyDays; brush: Brush | null }) {
  const t = useText();
  const cache = useQueryClient();
  const { server, queries, format } = useServer();
  const sheet = useDaySheet();
  const { queryKey } = queries.myDays;
  interface Change {
    date: string;
    /** Missing goes back to the usual day. */
    spans?: HourSpan[];
    before?: DayHours;
  }
  const { mutate } = useMutation({
    scope: { id: 'days' },
    mutationKey: ['days'],
    mutationFn: async ({ date, spans }: Change) => {
      const path = { guildId: server.id, date };
      return (
        await (spans
          ? saveMyDay({ path, body: { spans }, throwOnError: true })
          : resetMyDay({ path, throwOnError: true }))
      ).data;
    },
    onMutate: async ({ date, spans }) => {
      await cache.cancelQueries({ queryKey });
      if (spans)
        cache.setQueryData(
          queryKey,
          (old) =>
            old && {
              ...old,
              days: old.days.map((day) => (day.date === date ? { ...day, spans, changed: true } : day)),
            },
        );
    },
    onError: (error) => toast.error(error.message || t('Error_Save')),
    onSuccess: (saved, { date, spans, before }) => {
      if (!before) return;
      const quiet = (list: HourSpan[]) =>
        list.reduce((sum, span) => sum + (span.kind === 'doNotDisturb' ? span.to - span.from : 0), 0);
      const kept = spans !== undefined && quiet(saved.spans) > quiet(spans);
      toast.success(t(kept ? 'Hours_QuietStays' : spans ? 'Plan_Saved' : 'Hours_DoneReset'), {
        id: 'hours',
        action: {
          label: t('Undo'),
          onClick: () => mutate(before.changed ? { date, spans: before.spans } : { date }),
        },
      });
    },
    onSettled: () => {
      if (cache.isMutating({ mutationKey: ['days'] }) > 1) return;
      for (const part of [
        ['plan', 'hours'],
        ['home', 'free'],
      ])
        void cache.invalidateQueries({ queryKey: [...queries.key, ...part] });
    },
  });
  return (
    <>
      <Card className="p-4 md:p-5">
        {data.days.map((day) => {
          const { date, spans, changed, events } = day;
          const name = format.shortDate(noon(date));
          const edit = () =>
            sheet.edit({ key: date, title: format.fullDay(noon(date)), description: t('Hours_OnlyDate'), spans });
          const note = date === data.today ? 'Today' : 'Hours_AsUsual';
          return (
            <DayRow
              key={date}
              label={edited(
                name,
                name,
                changed ? <span className="text-warn">{t('Hours_Changed')}</span> : t(note),
                edit,
              )}
              spans={spans}
              events={events}
              brush={brush}
              onPaint={(next) => mutate({ date, spans: next, before: day })}
              action={
                <>
                  {changed && (
                    <IconButton
                      className="max-md:border-transparent"
                      label={`${t('Hours_Reset')}: ${name}`}
                      onClick={() => mutate({ date, before: day })}
                    >
                      <Icon name="refresh" />
                    </IconButton>
                  )}
                  <Pencil label={`${t('Hours_Edit')}: ${name}`} onClick={edit} />
                </>
              }
            />
          );
        })}
        <DayScale actions />
        <Legend kinds={['free', 'maybe', 'doNotDisturb', 'event']}>
          <span>{t('Hours_Zone', data.timeZone)}</span>
        </Legend>
      </Card>
      <QuietDates quiet={data.quiet} today={data.today} />
      {sheet.day && (
        <DaySheet
          key={sheet.day.key + JSON.stringify(sheet.day.spans)}
          day={sheet.day}
          open={sheet.open}
          close={sheet.close}
          onSave={(spans) => {
            const before = data.days.find((day) => day.date === sheet.day?.key);
            if (before) mutate({ date: before.date, spans, before });
          }}
        />
      )}
    </>
  );
}

/** Do not disturb for a trip or an exam week. */
function QuietDates({ quiet, today }: { quiet: QuietPeriod[]; today: string }) {
  const t = useText();
  const { server, format } = useServer();
  const path = { guildId: server.id };
  const [first, setFirst] = useState(today);
  const [last, setLast] = useState(today);
  const [whole, setWhole] = useState(true);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('18:00');
  const refresh = [
    ['plan', 'hours'],
    ['home', 'free'],
  ];
  const add = useChange({
    send: () =>
      addQuietDates({
        path,
        body: { first, last, start: whole ? null : start, end: whole ? null : end },
        throwOnError: true,
      }),
    done: 'Plan_Saved',
    refresh,
  });
  const remove = useChange<string>({
    send: (id) => removeQuietDates({ path: { ...path, id }, throwOnError: true }),
    done: 'Quiet_Removed',
    refresh,
  });
  const at = (value: string) => `${format.shortDate(value)}, ${format.time(value)}`;
  return (
    <Card className="mt-4 space-y-3 p-5">
      <div>
        <h2 className="text-heading font-semibold">{t('Quiet_Title')}</h2>
        <p className="mt-0.5 text-small text-text-subtle">{t('Quiet_Hint')}</p>
      </div>
      {quiet.length > 0 && (
        <ul className="divide-y divide-border">
          {quiet.map((period) => (
            <li key={period.id} className="flex items-center gap-3 py-1.5">
              <Swatch kind="doNotDisturb" />
              <span className="flex-1">
                {at(period.start)} – {at(period.end)}
              </span>
              <IconButton
                label={`${t('Hours_Remove')}: ${at(period.start)}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(period.id)}
                className="border-transparent"
              >
                <Icon name="close" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <Field label={t('Quiet_First')}>
          <input
            type="date"
            required
            min={today}
            value={first}
            onChange={(event) => {
              setFirst(event.target.value);
              if (event.target.value > last) setLast(event.target.value);
            }}
            className={cn(inputClass, 'w-auto')}
          />
        </Field>
        <Field label={t('Quiet_Last')}>
          <input
            type="date"
            required
            min={first || today}
            value={last}
            onChange={(event) => setLast(event.target.value)}
            className={cn(inputClass, 'w-auto')}
          />
        </Field>
        {!whole && (
          <>
            <Field label={t('Plan_From')}>
              <input
                type="time"
                required
                value={start}
                onChange={(event) => setStart(event.target.value)}
                className={cn(inputClass, 'w-32')}
              />
            </Field>
            <Field label={t('Plan_To')}>
              <input
                type="time"
                required
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                className={cn(inputClass, 'w-32')}
              />
            </Field>
          </>
        )}
        <Check label={t('Quiet_Whole')} checked={whole} onChange={(event) => setWhole(event.target.checked)} />
        <Button type="submit" disabled={add.isPending}>
          {t('Quiet_Add')}
        </Button>
      </form>
    </Card>
  );
}

function Everyone() {
  const { queries, format } = useServer();
  const today = format.dateOf(new Date());
  const [date, setDate] = useState(today);
  const query = useQuery({ ...queries.board({}, date), placeholderData: (old) => old });
  return (
    <>
      <DayStrip from={today} value={date} onChange={setDate} />
      <Loaded query={query} skeleton="h-96">
        {(board) => <Board board={board} date={date} />}
      </Loaded>
    </>
  );
}

function Board({ board, date }: { board: PlanBoard; date: string }) {
  const t = useText();
  const navigate = useNavigate();
  const { server, session, person, format } = useServer();
  const [member, setMember] = useState<string>();
  const [open, setOpen] = useState(false);
  const rank = (row: PlanBoard['rows'][number]) =>
    row.userId === session.userId ? 2 : row.spans.length > 0 || row.events.length > 0 ? 1 : 0;
  const rows = board.rows.toSorted(
    (a, b) => rank(b) - rank(a) || person(a.userId).name.localeCompare(person(b.userId).name),
  );
  const shown = rows.filter((row) => rank(row) > 0);
  const quiet = rows.length - shown.length;
  const counts = freeByHour(board.rows);
  const past = board.date === board.today ? format.hourNow() : -1;
  const left = counts.map((count, hour) => (hour > past ? count : 0));
  const best = left.indexOf(Math.max(...left));
  const most = left[best] ?? 0;
  const plan = (hour: number) =>
    void navigate({
      to: '/servers/$serverId/events/new',
      params: { serverId: server.id },
      search: { date, from: hour * 60 },
    });
  if (shown.length <= 1 && most === 0) return <Empty title={t('Board_EmptyTitle')} body={t('Board_EmptyBody')} />;
  return (
    <Card className="p-4 md:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="min-w-48 flex-1 text-heading font-semibold">
          {most > 0 ? t('Board_Best', format.minutes(best * 60), most) : t('Board_NobodyLeft')}
        </h2>
        {most > 0 && (
          <Button variant="primary" onClick={() => plan(best)}>
            {t('Board_Plan', format.minutes(best * 60))}
          </Button>
        )}
      </div>
      {shown.map((row) => {
        const { name, avatarUrl } = person(row.userId);
        const me = row.userId === session.userId;
        const show = () => {
          setMember(row.userId);
          setOpen(true);
        };
        return (
          <DayRow
            key={row.userId}
            label={
              <button
                type="button"
                onClick={show}
                className="flex min-h-9 min-w-0 items-center gap-2 rounded-control text-left hover:underline"
              >
                <Avatar id={row.userId} name={name} url={avatarUrl} className="size-7 max-md:hidden" />
                <span className="truncate text-small">{me ? t('Plan_You') : name}</span>
              </button>
            }
            spans={row.spans}
            events={row.events}
            onHour={plan}
            action={
              <IconButton label={t('Board_VoiceOf', name)} onClick={show} className="max-md:border-transparent">
                <Icon name="voice" />
              </IconButton>
            }
          />
        );
      })}
      <DayScale actions />
      <Legend kinds={['free', 'maybe', 'doNotDisturb', 'voice', 'event']}>
        <span>{t('Hours_Zone', board.timeZone)}</span>
      </Legend>
      <p className="mt-2 text-small text-text-subtle">
        {t('Board_Hint')} {quiet > 0 && t.count('Board_NoHours', quiet)}
      </p>
      {member && <MemberVoiceSheet memberId={member} open={open} close={() => setOpen(false)} />}
    </Card>
  );
}
