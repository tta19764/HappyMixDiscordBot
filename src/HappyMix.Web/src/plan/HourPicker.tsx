import { type PointerEvent, useRef } from 'react';
import { useText } from '@/lib/useText';

const hours = Array.from({ length: 24 }, (_, hour) => hour);

/** 00, 06, … under a day drawn as a row. */
export const HourScale = () => (
  <div aria-hidden="true" className="flex justify-between pt-1 text-caption text-text-subtle">
    {['00', '06', '12', '18', '24'].map((hour) => (
      <span key={hour}>{hour}</span>
    ))}
  </div>
);

/** The hour under the pointer in a row of 24. */
export const hourAt = (event: PointerEvent<HTMLElement>, row = event.currentTarget) => {
  const { left, width } = row.getBoundingClientRect();
  return Math.min(23, Math.max(0, Math.floor(((event.clientX - left) / width) * 24)));
};

/** How many are free each hour, as bars; dragging over them picks the time. The time fields do the same by keyboard. */
export function HourPicker({
  counts,
  total,
  from,
  to,
  onPick,
}: {
  counts: number[];
  total: number;
  from: number;
  to: number;
  onPick: (from: number, to: number) => void;
}) {
  const t = useText();
  const start = useRef<number>(null);
  const drag = (event: PointerEvent<HTMLElement>) => {
    if (start.current === null) return;
    const hour = hourAt(event);
    onPick(Math.min(start.current, hour) * 60, (Math.max(start.current, hour) + 1) * 60);
  };
  return (
    <div>
      <div
        aria-hidden="true"
        className="grid h-21 cursor-crosshair touch-pan-y grid-cols-24 gap-0.5 select-none"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = hourAt(event);
          drag(event);
        }}
        onPointerMove={drag}
        onPointerUp={() => {
          start.current = null;
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
      >
        {hours.map((hour) => {
          const end = to > from ? to : to + 1440;
          const chosen = hour * 60 < end && hour * 60 + 60 > from;
          const count = counts[hour] ?? 0;
          return (
            <span
              key={hour}
              title={t('New_FreeAt', `${String(hour).padStart(2, '0')}:00`, count, total)}
              className={
                chosen
                  ? 'flex items-end rounded-[3px] bg-inherit-tint shadow-[inset_0_-2px_var(--hm-inherit)]'
                  : 'flex items-end rounded-[3px] hover:bg-hover'
              }
            >
              <span
                className="w-full rounded-[2px] bg-mint-fill motion-safe:transition-[height] motion-safe:duration-180"
                style={{ height: `${total ? (count / total) * 100 : 0}%` }}
              />
            </span>
          );
        })}
      </div>
      <HourScale />
    </div>
  );
}
