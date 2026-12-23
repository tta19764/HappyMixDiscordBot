import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { type DayHours, type HourSpan, resetMyDay, saveMyDay } from '@/api/generated';
import { type Brush, dayEnd, paint } from '@/plan/spans';
import { useChange } from '../../../src/changes';
import { noon } from '../../../src/format';
import { useServer, useText } from '../../../src/server';
import type { TextKey } from '../../../src/text';
import { type Colors, useColors } from '../../../src/theme';
import { Button, Card, Icon, Loaded, Screen, Segments, Sheet, Txt } from '../../../src/ui';

const kinds = { free: 'Hours_Free', maybe: 'Hours_Maybe', doNotDisturb: 'Hours_Quiet' } as const satisfies Record<
  Brush,
  TextKey
>;
const kindColor = (colors: Colors, kind: HourSpan['kind']) =>
  ({ free: colors.mint, maybe: colors.warn, doNotDisturb: colors.danger, voice: colors.slate })[kind];

export default function Hours() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.myDays);
  const [edited, setEdited] = useState<DayHours>();
  return (
    <Screen onRefresh={query.refetch}>
      <Txt size="title">{t('Hours_ThisWeek')}</Txt>
      <Loaded query={query}>
        {(data) => (
          <>
            <Card style={{ paddingVertical: 4 }}>
              {data.days.map((day) => (
                <DayRow key={day.date} day={day} today={day.date === data.today} onPress={() => setEdited(day)} />
              ))}
            </Card>
            <Txt size="small" tone="subtle">
              {t('Hours_Zone', data.timeZone)}
            </Txt>
          </>
        )}
      </Loaded>
      {edited && <DaySheet key={edited.date} day={edited} close={() => setEdited(undefined)} />}
    </Screen>
  );
}

function DayRow({ day, today, onPress }: { day: DayHours; today: boolean; onPress: () => void }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const summary =
    day.spans.map((span) => `${format.minutes(span.from)}–${format.minutes(span.to)}`).join(', ') || t('Hours_None');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('Hours_Edit')}
      onPress={onPress}
      style={{ paddingVertical: 12, gap: 8 }}
    >
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Txt bold style={{ flex: 1 }}>
          {format.shortDate(noon(day.date))}
        </Txt>
        <Txt size="caption" tone={day.changed ? 'warn' : 'subtle'}>
          {t(day.changed ? 'Hours_Changed' : today ? 'Today' : 'Hours_AsUsual')}
        </Txt>
        <Icon name="pencil" size={16} color={colors.subtle} />
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.surface2, overflow: 'hidden' }}>
        {day.spans.map((span) => (
          <View
            key={span.from}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${(span.from / dayEnd) * 100}%`,
              width: `${((span.to - span.from) / dayEnd) * 100}%`,
              backgroundColor: kindColor(colors, span.kind),
            }}
          />
        ))}
      </View>
      <Txt size="small" tone="muted">
        {summary}
      </Txt>
    </Pressable>
  );
}

const step = 30;

function DaySheet({ day, close }: { day: DayHours; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [rows, setRows] = useState(() =>
    day.spans.flatMap((span, id) =>
      span.kind === 'voice' ? [] : [{ id, from: span.from, to: span.to, kind: span.kind }],
    ),
  );
  const path = { guildId: server.id, date: day.date };
  const change = useChange<HourSpan[] | null>({
    send: (spans) =>
      spans ? saveMyDay({ path, body: { spans }, throwOnError: true }) : resetMyDay({ path, throwOnError: true }),
    done: (spans) => t(spans ? 'Plan_Saved' : 'Hours_DoneReset'),
    parts: [
      ['plan', 'hours'],
      ['home', 'free'],
    ],
  });
  const send = (spans: HourSpan[] | null) => change.mutate(spans, { onSuccess: close });
  const edit = (id: number, next: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...next } : row)));
  return (
    <Sheet open close={close} title={format.fullDay(noon(day.date))}>
      <Txt size="small" tone="muted">
        {t(rows.length === 0 ? 'Hours_NoneThisDay' : 'Hours_OnlyDate')}
      </Txt>
      {rows.map((row) => (
        <Card key={row.id} style={{ gap: 12, padding: 12 }}>
          <Time
            label={t('Plan_From')}
            value={row.from}
            least={0}
            most={row.to - step}
            onChange={(from) => edit(row.id, { from })}
          />
          <Time
            label={t('Plan_To')}
            value={row.to}
            least={row.from + step}
            most={dayEnd}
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
      <Button
        kind="primary"
        busy={change.isPending}
        // Later rows win where two overlap.
        onPress={() => send(rows.reduce<HourSpan[]>((spans, row) => paint(spans, row.from, row.to, row.kind), []))}
      >
        {t('Plan_Save')}
      </Button>
      {day.changed && (
        <Button kind="quiet" disabled={change.isPending} onPress={() => send(null)}>
          {t('Hours_Reset')}
        </Button>
      )}
    </Sheet>
  );
}

function Time({
  label,
  value,
  least,
  most,
  onChange,
}: {
  label: string;
  value: number;
  least: number;
  most: number;
  onChange: (value: number) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const colors = useColors();
  const button = (by: number, name: string, sign: string) => {
    const next = value + by;
    const off = next < least || next > most;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${name}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(next)}
        style={{
          width: 48,
          height: 48,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: off ? 0.35 : 1,
        }}
      >
        <Txt size="heading">{sign}</Txt>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Txt tone="muted" style={{ flex: 1 }}>
        {label}
      </Txt>
      {button(-step, t('Mobile_Earlier'), '−')}
      <Txt bold style={{ width: 56, textAlign: 'center' }}>
        {format.minutes(value)}
      </Txt>
      {button(step, t('Mobile_Later'), '+')}
    </View>
  );
}
