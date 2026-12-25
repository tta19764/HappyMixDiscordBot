import { type ReactNode, useState } from 'react';
import { axis } from '@/inventory/filter';
import { noon } from '@/lib/format';
import { useServer } from '@/shell/ServerContext';

export interface DayValue {
  day: string;
  value: number;
}

/** A value day by day. The scale starts near the lowest value, so the line shows changes, not sizes. */
export function DayLine({
  days,
  label,
  text,
  note,
}: {
  /** At least two. */
  days: DayValue[];
  label: string;
  text: (value: number) => string;
  /** More about the chosen day, after its value. */
  note?: (index: number) => ReactNode;
}) {
  const { format } = useServer();
  const [chosen, setChosen] = useState<number>();
  const last = days.length - 1;
  const at = Math.min(chosen ?? last, last);
  const day = days[at] as DayValue;
  const { from, to, marks } = axis(days.map((item) => item.value));
  const x = (index: number) => (index / last) * 100;
  const y = (value: number) => 100 - ((value - from) / (to - from)) * 100;
  const line = days.map((item, index) => `${x(index)},${y(item.value)}`).join(' ');
  const every = Math.ceil(days.length / 5);
  return (
    <>
      <p className="mb-3 text-small text-text-muted" aria-live="polite">
        {format.shortDate(noon(day.day))}: <b className="font-semibold text-text tabular-nums">{text(day.value)}</b>
        {note?.(at)}
      </p>
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="flex h-48 flex-col-reverse justify-between text-right text-caption text-text-subtle tabular-nums"
        >
          {marks.map((mark) => (
            <span key={mark} className="flex h-0 items-center justify-end whitespace-nowrap">
              {text(mark)}
            </span>
          ))}
        </div>
        <div className="@container min-w-0 flex-1">
          <div className="relative h-48 rounded-control has-focus-visible:outline-2 has-focus-visible:outline-focus">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col-reverse justify-between">
              {marks.map((mark) => (
                <span key={mark} className="-mb-px h-px bg-border" />
              ))}
            </div>
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="page-in absolute inset-0 size-full overflow-visible"
            >
              <polyline
                points={line}
                fill="none"
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-mint-fill"
              />
            </svg>
            <span
              aria-hidden="true"
              className="absolute inset-y-0 w-px bg-border-strong"
              style={{ left: `${x(at)}%`, opacity: chosen === undefined ? 0 : 1 }}
            />
            <span
              aria-hidden="true"
              className="absolute size-3 -translate-1/2 rounded-full border-2 border-surface bg-mint-fill"
              style={{ left: `${x(at)}%`, top: `${y(day.value)}%` }}
            />
            {/* The day is chosen by pointing, dragging or with the arrow keys. */}
            <input
              type="range"
              min={0}
              max={last}
              value={at}
              aria-label={label}
              aria-valuetext={`${format.shortDate(noon(day.day))}: ${text(day.value)}`}
              onChange={(event) => setChosen(Number(event.target.value))}
              onMouseMove={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                const place = Math.round(((event.clientX - box.left) / box.width) * last);
                setChosen(Math.max(0, Math.min(last, place)));
              }}
              onMouseLeave={() => setChosen(undefined)}
              onBlur={() => setChosen(undefined)}
              className="absolute inset-0 size-full cursor-crosshair touch-pan-y opacity-0"
            />
          </div>
          <div aria-hidden="true" className="relative h-6 text-caption text-text-subtle">
            {days.map(
              (item, index) =>
                (last - index) % every === 0 && (
                  <span
                    key={item.day}
                    className={`absolute top-1.5 whitespace-nowrap ${index === last ? '-translate-x-full' : index === 0 ? '' : '-translate-x-1/2'} ${((last - index) / every) % 2 === 1 ? '@max-md:hidden' : ''}`}
                    style={{ left: `${x(index)}%` }}
                  >
                    {format.dayShortMonth(noon(item.day))}
                  </span>
                ),
            )}
          </div>
        </div>
      </div>
    </>
  );
}
