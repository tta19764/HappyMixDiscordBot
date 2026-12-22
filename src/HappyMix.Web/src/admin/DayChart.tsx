import { useState } from 'react';
import type { ActivityDay } from '@/api/generated';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { scale } from './active';

/** A bar for each day; the part on top (muted time, bots) is grey. The line above says what the chosen day had. */
export function DayChart({
  title,
  days,
  value,
  split,
  show,
  units,
  color,
  people,
}: {
  title: string;
  days: ActivityDay[];
  value: (day: ActivityDay) => number;
  split?: { of: (day: ActivityDay) => number; names: [string, string] };
  show: (value: number) => string;
  units: 'time' | 'count';
  color: string;
  /** Also say how many people it was. */
  people?: boolean;
}) {
  const t = useText();
  const part = split?.of ?? (() => 0);
  const { format } = useServer();
  const [chosen, setChosen] = useState<number>();
  const { step, lines } = scale(Math.max(0, ...days.map(value)), units);
  const top = step * lines;
  const marks = Array.from({ length: lines + 1 }, (_, line) => line * step);
  // About six dates under the bars, each with a line up through the chart.
  const every = Math.ceil(days.length / 6);
  const dated = (index: number) => (days.length - 1 - index) % every === 0;
  const total = days.reduce((sum, day) => sum + value(day), 0);
  const day = chosen === undefined ? undefined : days[chosen];
  const date = (item: ActivityDay | undefined) => (item ? format.shortDate(noon(item.day)) : '');
  return (
    <Block title={title}>
      <p className="-mt-2 mb-3 min-h-10 text-small text-text-muted" aria-live="polite">
        {day
          ? `${date(day)}: ${show(value(day))}${part(day) > 0 ? ` (${split?.names[1].toLowerCase()}: ${show(part(day))})` : ''}${people ? ` · ${t('Act_People', day.people)}` : ''}`
          : t('Act_Total', show(total), show(total / days.length))}
      </p>
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="flex h-44 flex-col-reverse justify-between text-right text-caption text-text-subtle tabular-nums"
        >
          {marks.map((mark) => (
            <span key={mark} className="flex h-0 items-center justify-end whitespace-nowrap">
              {mark === 0 ? '0' : show(mark)}
            </span>
          ))}
        </div>
        <div className="@container min-w-0 flex-1">
          <div className="relative h-44">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col-reverse justify-between">
              {marks.map((mark) => (
                <span key={mark} className={cn('-mb-px h-px', mark === 0 ? 'bg-border-strong' : 'bg-border')} />
              ))}
            </div>
            <div aria-hidden="true" className="absolute inset-0 flex">
              {days.map((item, index) => (
                <span key={item.day} className="flex flex-1 justify-center">
                  {dated(index) && <span className="w-px bg-border" />}
                </span>
              ))}
            </div>
            <fieldset
              aria-label={title}
              className="absolute inset-0 flex items-end"
              onMouseLeave={() => setChosen(undefined)}
            >
              {days.map((item, index) => {
                const all = value(item);
                return (
                  <button
                    key={item.day}
                    type="button"
                    tabIndex={index === days.length - 1 ? 0 : -1}
                    aria-label={`${date(item)}: ${show(all)}`}
                    onMouseEnter={() => setChosen(index)}
                    onFocus={() => setChosen(index)}
                    onBlur={() => setChosen(undefined)}
                    onClick={() => setChosen(index)}
                    onKeyDown={(event) => {
                      const next =
                        event.key === 'ArrowLeft'
                          ? event.currentTarget.previousElementSibling
                          : event.key === 'ArrowRight'
                            ? event.currentTarget.nextElementSibling
                            : null;
                      (next as HTMLElement | null)?.focus();
                    }}
                    className={cn(
                      'group flex h-full min-w-0 flex-1 flex-col justify-end px-px transition-opacity duration-120',
                      chosen !== undefined && chosen !== index && 'opacity-50',
                    )}
                  >
                    {all > 0 && (
                      <span
                        className="flex min-h-0.5 w-full flex-col overflow-hidden rounded-t-[2px]"
                        style={{ height: `${(all / top) * 100}%` }}
                      >
                        <span className="bg-border-strong" style={{ height: `${(part(item) / all) * 100}%` }} />
                        <span className={cn('flex-1', color)} />
                      </span>
                    )}
                  </button>
                );
              })}
            </fieldset>
          </div>
          <div aria-hidden="true" className="flex text-caption text-text-subtle">
            {days.map((item, index) => (
              <span key={item.day} className="h-5 min-w-0 flex-1">
                {dated(index) && (
                  <span
                    className={cn(
                      'flex pt-1 whitespace-nowrap',
                      index === days.length - 1 ? 'justify-end' : 'justify-center',
                    )}
                  >
                    {/* Every other one in a narrow chart, so they don’t run into each other. */}
                    <span className={cn(((days.length - 1 - index) / every) % 2 === 1 && '@max-md:hidden')}>
                      {format.dayShortMonth(noon(item.day))}
                    </span>
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
      {split && (
        <ul className="mt-2 flex flex-wrap gap-4 text-small text-text-muted">
          {[color, 'bg-border-strong'].map((swatch, index) => (
            <li key={swatch} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('size-2.5 rounded-[2px]', swatch)} />
              {split.names[index]}
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}
