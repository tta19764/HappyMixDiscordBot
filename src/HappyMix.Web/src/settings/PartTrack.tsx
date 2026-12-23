import { type ReactNode, useRef } from 'react';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { type Grip, movePart, type Part } from './cut';

/** The part of a sound or a video to keep: its edges and the part itself can be dragged or moved with the arrow keys. */
export function PartTrack({
  title,
  part,
  length,
  most,
  jump = false,
  strip,
  onChange,
  children,
}: {
  title: string;
  part: Part;
  /** All in seconds: the whole length, and the longest part. */
  length: number;
  most: number;
  /** A press outside the part brings all of it there, and not only the nearest edge. */
  jump?: boolean;
  /** What lies under the part; it fills its frame. */
  strip: ReactNode;
  onChange: (part: Part) => void;
  children: ReactNode;
}) {
  const t = useText();
  const { format } = useServer();
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ grip: Grip; at: number; part: Part }>(null);
  const at = (x: number) => {
    const box = track.current?.getBoundingClientRect();
    return box ? ((x - box.left) / box.width) * length : 0;
  };
  const percent = (value: number) => `${(value / length) * 100}%`;
  const edge = (grip: 'start' | 'end') => (
    <span
      role="slider"
      tabIndex={0}
      data-grip={grip}
      aria-label={t(grip === 'start' ? 'Snd_CutStart' : 'Snd_CutEnd')}
      aria-valuemin={0}
      aria-valuemax={Number(length.toFixed(1))}
      aria-valuenow={Number(part[grip].toFixed(1))}
      aria-valuetext={t('Snd_Seconds', format.number(part[grip], 1))}
      onKeyDown={(event) => {
        const by = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[
          event.key
        ];
        if (!by) return;
        event.preventDefault();
        onChange(movePart(part, grip, by, length, most));
      }}
      className={cn(
        'absolute inset-y-0 grid w-6 cursor-ew-resize touch-none place-items-center before:h-full before:w-1.5 before:rounded-full before:bg-mint-fill focus-visible:outline-2 focus-visible:outline-focus',
        grip === 'start' ? '-left-3' : '-right-3',
      )}
    />
  );
  return (
    <fieldset className="min-w-0 rounded-card border border-border bg-sunken p-3">
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-small font-medium">{title}</span>
        <span className="text-caption text-text-muted tabular-nums">
          {t(
            'Snd_CutTimes',
            format.number(part.start, 1),
            format.number(part.end, 1),
            format.number(part.end - part.start, 1),
          )}
        </span>
      </div>
      <div className="my-3 px-3">
        <div
          ref={track}
          className="relative h-16 touch-none select-none"
          onPointerDown={(event) => {
            const now = at(event.clientX);
            const target = event.target as HTMLElement;
            const held = target.closest<HTMLElement>('[data-grip]')?.dataset.grip as Grip | undefined;
            const nearest = now - part.start < part.end - now ? 'start' : 'end';
            const grip = held ?? (jump ? 'move' : nearest);
            const old = grip === 'move' ? (part.start + part.end) / 2 : part[grip];
            const from = held ? part : movePart(part, grip, now - old, length, most);
            event.currentTarget.setPointerCapture(event.pointerId);
            onChange(from);
            drag.current = { grip, at: now, part: from };
          }}
          onPointerMove={(event) => {
            const now = drag.current;
            if (now) onChange(movePart(now.part, now.grip, at(event.clientX) - now.at, length, most));
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          {strip}
          <div
            data-grip="move"
            className="absolute inset-y-0 cursor-grab touch-none rounded-control border border-mint bg-mint-tint/30 active:cursor-grabbing"
            style={{ left: percent(part.start), width: percent(part.end - part.start) }}
          >
            {edge('start')}
            {edge('end')}
          </div>
        </div>
      </div>
      {children}
    </fieldset>
  );
}
