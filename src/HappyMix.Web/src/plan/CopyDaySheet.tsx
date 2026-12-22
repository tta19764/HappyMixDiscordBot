import { useState } from 'react';
import type { DayOfWeek, HourSpan } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { weekdays } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { kindNames, Swatch } from './DayRow';
import { WeekdayPicker } from './WeekdayPicker';

/** Puts one day's hours on other days of the usual week. */
export function CopyDaySheet({
  day,
  spans,
  open,
  close,
  onCopy,
}: {
  day: DayOfWeek;
  spans: HourSpan[];
  open: boolean;
  close: () => void;
  onCopy: (days: DayOfWeek[]) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const [days, setDays] = useState<DayOfWeek[]>([]);
  const others = weekdays.filter((item) => item !== day);
  const working = weekdays.slice(0, 5).filter((item) => item !== day);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Hours_CopyTitle', format.weekday(day))}
      description={t('Hours_CopyHint')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={days.length === 0}
          onClick={() => {
            onCopy(days);
            close();
          }}
        >
          {t('Hours_CopyGo')}
        </Button>
      }
    >
      <ul className="mb-5 space-y-1.5 rounded-card border border-border p-3">
        {spans.map((span) => (
          <li key={span.from} className="flex items-center gap-2">
            <Swatch kind={span.kind} />
            <span className="font-medium tabular-nums">
              {format.minutes(span.from)}–{format.minutes(span.to)}
            </span>
            <span className="text-text-muted">{t(kindNames[span.kind])}</span>
          </li>
        ))}
      </ul>
      <p className="mb-2 font-semibold">{t('Hours_CopyTo')}</p>
      <WeekdayPicker label={t('Hours_CopyTo')} value={days} onChange={setDays} disabled={[day]} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="quiet" onClick={() => setDays(working)}>
          {t('Hours_CopyWorkdays')}
        </Button>
        <Button variant="quiet" onClick={() => setDays(others)}>
          {t('Hours_CopyAll')}
        </Button>
      </div>
    </Sheet>
  );
}
