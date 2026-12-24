import { type ReactNode, useRef, useState } from 'react';
import type { BusySpan, HourKind, HourSpan } from '@/api/generated';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { HourScale, hourAt } from './HourPicker';
import { type Brush, dayEnd, paint, same } from './spans';

const looks: Record<HourKind, string> = {
  free: 'bg-mint-fill',
  maybe: 'hatched border border-mint-fill text-mint-fill',
  doNotDisturb: 'bg-danger-tint border border-danger-line',
  voice: 'bg-inherit-tint border border-inherit',
};
export const kindNames: Record<HourKind, TextKey> = {
  free: 'Hours_Free',
  maybe: 'Hours_Maybe',
  doNotDisturb: 'Hours_Quiet',
  voice: 'Hours_Guess',
};
const columns = 'grid items-center gap-2 md:gap-3';
const widths = {
  plain: 'grid-cols-[4.75rem_minmax(0,1fr)] md:grid-cols-[9rem_minmax(0,1fr)]',
  /** With room for two buttons at the end. */
  actions: 'grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] md:grid-cols-[9rem_minmax(0,1fr)_5rem]',
};

export const Swatch = ({ kind }: { kind: HourKind | 'event' }) => (
  <span className={cn('size-3.5 shrink-0 rounded-[3px]', kind === 'event' ? 'bg-c-violet' : looks[kind])} />
);

export const Legend = ({ kinds, children }: { kinds: (HourKind | 'event')[]; children?: ReactNode }) => {
  const t = useText();
  return (
    <p className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1.5 text-small text-text-subtle">
      {kinds.map((kind) => (
        <span key={kind} className="flex items-center gap-1.5">
          <Swatch kind={kind} />
          {t(kind === 'event' ? 'Hours_Event' : kind === 'doNotDisturb' ? 'Hours_QuietLong' : kindNames[kind])}
        </span>
      ))}
      {children}
    </p>
  );
};

export const DayScale = ({ actions }: { actions?: boolean }) => (
  <div className={cn(columns, widths[actions ? 'actions' : 'plain'])}>
    <span />
    <HourScale />
  </div>
);

/** One day as a bar from 0 to 24. With a mouse its hours are painted with the brush; the page saves what comes out. */
export function DayRow({
  label,
  spans,
  events = [],
  brush,
  onPaint,
  onHour,
  action,
}: {
  label: ReactNode;
  spans: HourSpan[];
  events?: BusySpan[];
  /** Null erases. */
  brush?: Brush | null;
  onPaint?: (spans: HourSpan[]) => void;
  onHour?: (hour: number) => void;
  action?: ReactNode;
}) {
  const t = useText();
  const { format } = useServer();
  const start = useRef<number>(null);
  const [draft, setDraft] = useState<HourSpan[]>();
  const shown = draft ?? spans;
  const describe = (from: number, to: number, what: string) => `${format.minutes(from)}–${format.minutes(to)}: ${what}`;
  const summary = [
    ...shown.map((span) => describe(span.from, span.to, t(kindNames[span.kind]))),
    ...events.map((event) => describe(event.from, event.to, event.title ?? t('Hours_Busy'))),
  ];
  const at = (span: { from: number; to: number }) => ({
    left: `${(span.from / dayEnd) * 100}%`,
    width: `${((span.to - span.from) / dayEnd) * 100}%`,
  });
  return (
    <div className={cn(columns, widths[action ? 'actions' : 'plain'], 'py-1')}>
      {label}
      {/* The pencil next to the row does the same by keyboard and touch. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: as above. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above. */}
      <div
        className={cn(
          'relative h-8 overflow-hidden rounded-control bg-surface-2 select-none',
          onPaint && 'md:cursor-crosshair',
          onHour && 'cursor-pointer',
        )}
        onClick={(event) => onHour?.(hourAt(event as never))}
        onPointerDown={(event) => {
          // A finger scrolls the page instead.
          if (!onPaint || brush === undefined || event.pointerType === 'touch' || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const hour = hourAt(event);
          start.current = hour;
          setDraft(paint(spans, hour * 60, hour * 60 + 60, brush));
        }}
        onPointerMove={(event) => {
          if (start.current === null || brush === undefined) return;
          const hour = hourAt(event);
          const [first, last] = [Math.min(start.current, hour), Math.max(start.current, hour) + 1];
          setDraft(paint(spans, first * 60, last * 60, brush));
        }}
        onPointerUp={() => {
          if (start.current === null) return;
          start.current = null;
          setDraft(undefined);
          if (draft && !same(draft, spans)) onPaint?.(draft);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDraft(undefined);
        }}
      >
        <span className="sr-only">{summary.length > 0 ? summary.join('; ') : t('Hours_None')}</span>
        {shown.map((span) => (
          <span
            key={`${span.from}-${span.kind}`}
            title={describe(span.from, span.to, t(kindNames[span.kind]))}
            className={cn('absolute inset-y-0 rounded-[3px]', looks[span.kind])}
            style={at(span)}
          />
        ))}
        {/* Lines between the hours. */}
        <span aria-hidden="true" className="hour-lines pointer-events-none absolute inset-0" />
        {events.map((event) => (
          <span
            key={`${event.from}-${event.eventId}`}
            title={describe(event.from, event.to, event.title ?? t('Hours_Busy'))}
            className="absolute bottom-0 h-1.5 bg-c-violet"
            style={at(event)}
          />
        ))}
      </div>
      {action && <div className="flex justify-end md:gap-1">{action}</div>}
    </div>
  );
}
