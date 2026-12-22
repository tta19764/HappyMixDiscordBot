import { useState } from 'react';
import type { DayOfWeek, HourSpan } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { weekdays } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { kindNames, Swatch } from './DayRow';
import { inputClass, Segments } from './parts';
import { type Brush, paint, toMinutes, toTime } from './spans';

const kinds: Brush[] = ['free', 'maybe', 'doNotDisturb'];

export interface EditedDay {
  title: string;
  description: string;
  spans: HourSpan[];
  /** A day of the usual week, which can be copied to other days. */
  weekday?: DayOfWeek;
}

/** The exact times of one day. */
export function DaySheet({
  day,
  open,
  close,
  onSave,
}: {
  day: EditedDay;
  open: boolean;
  close: () => void;
  onSave: (spans: HourSpan[], copyTo: DayOfWeek[]) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const [rows, setRows] = useState(() =>
    day.spans.map((span, index) => ({ id: index, from: toTime(span.from), to: toTime(span.to), kind: span.kind })),
  );
  const [copyTo, setCopyTo] = useState<DayOfWeek[]>([]);
  const change = (id: number, next: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...next } : row)));
  const minutes = rows.map((row) => ({ ...row, first: toMinutes(row.from), last: toMinutes(row.to, true) }));
  const wrong = minutes.some((row) => !row.from || !row.to || row.last <= row.first);
  const save = () => {
    // Later rows win where two overlap.
    onSave(
      minutes.reduce<HourSpan[]>((spans, row) => paint(spans, row.first, row.last, row.kind as Brush), []),
      copyTo,
    );
    close();
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={day.title}
      description={day.description}
      footer={
        <Button variant="primary" className="w-full" disabled={wrong} onClick={save}>
          {t('Plan_Save')}
        </Button>
      }
    >
      {rows.length === 0 && <p className="mb-3 text-text-muted">{t('Hours_NoneThisDay')}</p>}
      <ul className="space-y-3">
        {rows.map((row) => (
          <li key={row.id} className="space-y-2.5 rounded-card border border-border p-3">
            <div className="flex items-center gap-2">
              <input
                type="time"
                aria-label={t('Plan_From')}
                value={row.from}
                onChange={(event) => change(row.id, { from: event.target.value })}
                className={inputClass}
              />
              <span aria-hidden="true">–</span>
              <input
                type="time"
                aria-label={t('Plan_To')}
                value={row.to}
                onChange={(event) => change(row.id, { to: event.target.value })}
                className={inputClass}
              />
              <IconButton
                label={t('Hours_Remove')}
                onClick={() => setRows(rows.filter((item) => item !== row))}
                className="border-transparent"
              >
                <Icon name="close" />
              </IconButton>
            </div>
            <Segments
              label={t('Hours_Kind')}
              fill
              value={row.kind as Brush}
              onChange={(kind) => change(row.id, { kind })}
              options={kinds.map((kind) => ({
                value: kind,
                label: (
                  <>
                    <Swatch kind={kind} />
                    {t(kindNames[kind])}
                  </>
                ),
              }))}
            />
          </li>
        ))}
      </ul>
      {rows.length < 12 && (
        <Button
          className="mt-3"
          onClick={() =>
            setRows([
              ...rows,
              { id: Math.max(-1, ...rows.map((row) => row.id)) + 1, from: '20:00', to: '23:00', kind: 'free' },
            ])
          }
        >
          <Icon name="plus" />
          {t('Hours_Add')}
        </Button>
      )}
      <p className={cn('mt-3 text-small', wrong ? 'text-danger' : 'text-text-subtle')}>{t('Hours_MidnightHint')}</p>
      {day.weekday && (
        <fieldset className="mt-6">
          <legend className="mb-2 font-semibold">{t('Hours_CopyTo')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {weekdays
              .filter((item) => item !== day.weekday)
              .map((item) => {
                const on = copyTo.includes(item);
                return (
                  <Button
                    key={item}
                    aria-pressed={on}
                    onClick={() => setCopyTo(on ? copyTo.filter((other) => other !== item) : [...copyTo, item])}
                    className="px-3 aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
                  >
                    {format.weekday(item, 'short')}
                  </Button>
                );
              })}
          </div>
        </fieldset>
      )}
    </Sheet>
  );
}
