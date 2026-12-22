import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Button, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { firstPart, type Grip, movePart, type Part, peaks } from './cut';

const bars = 120;
let shared: AudioContext | undefined;
const context = () => {
  shared ??= new AudioContext();
  return shared;
};

/** Shows a sound as a waveform with the part to keep, whose edges can be dragged. */
export function CutEditor({
  source,
  most,
  onChange,
}: {
  /** A new file, or the address of a saved sound. */
  source: File | string;
  /** The longest part, in seconds. */
  most: number;
  onChange: (part: Part | undefined, length: number) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const [sound, setSound] = useState<AudioBuffer | 'loading' | 'unknown'>('loading');
  const [part, setPart] = useState<Part>({ start: 0, end: 0 });
  const [playing, setPlaying] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const player = useRef<AudioBufferSourceNode>(null);
  const drag = useRef<{ grip: Grip; at: number; part: Part }>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    let left = false;
    setSound('loading');
    changed.current(undefined, 0);
    const read = async () => {
      const bytes =
        typeof source === 'string'
          ? await fetch(source).then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(answer)))
          : await source.arrayBuffer();
      const buffer = await context().decodeAudioData(bytes);
      if (left) return;
      setPart(firstPart(buffer.duration, most));
      changed.current(firstPart(buffer.duration, most), buffer.duration);
      setSound(buffer);
    };
    read().catch(() => !left && setSound('unknown'));
    return () => {
      left = true;
      player.current?.stop();
      player.current = null;
    };
  }, [source, most]);

  const wave = useMemo(() => (typeof sound === 'string' ? [] : peaks(sound.getChannelData(0), bars)), [sound]);

  if (sound === 'loading') return <Skeleton className="h-32" />;
  if (sound === 'unknown')
    return (
      <p role="status" className="rounded-card border border-border bg-sunken p-3 text-small text-text-muted">
        {t(typeof source === 'string' ? 'Snd_CutUnknown' : 'Snd_CutNoPreview', most)}
      </p>
    );

  const length = sound.duration;
  const stop = () => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  };
  const change = (next: Part) => {
    setPart(next);
    onChange(next, length);
  };
  const listen = () => {
    if (playing) return stop();
    const node = context().createBufferSource();
    node.buffer = sound;
    node.connect(context().destination);
    node.onended = () => {
      if (player.current !== node) return;
      player.current = null;
      setPlaying(false);
    };
    void context().resume();
    node.start(0, part.start, part.end - part.start);
    player.current = node;
    setPlaying(true);
  };
  const at = (x: number) => {
    const box = track.current?.getBoundingClientRect();
    return box ? ((x - box.left) / box.width) * length : 0;
  };
  const seconds = (value: number) => t('Snd_Seconds', format.number(value, 1));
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
      aria-valuetext={seconds(part[grip])}
      onKeyDown={(event) => {
        const by = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[
          event.key
        ];
        if (!by) return;
        event.preventDefault();
        stop();
        change(movePart(part, grip, by, length, most));
      }}
      className={cn(
        'absolute inset-y-0 grid w-6 cursor-ew-resize touch-none place-items-center before:h-full before:w-1.5 before:rounded-full before:bg-mint-fill focus-visible:outline-2 focus-visible:outline-focus',
        grip === 'start' ? '-left-3' : '-right-3',
      )}
    />
  );
  return (
    <fieldset className="min-w-0 rounded-card border border-border bg-sunken p-3">
      <legend className="sr-only">{t('Snd_Cut')}</legend>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-small font-medium">{t('Snd_Cut')}</span>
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
            // A press outside the part brings the nearest edge there.
            const grip = held ?? (now - part.start < part.end - now ? 'start' : 'end');
            const from = held ? part : movePart(part, grip, now - part[grip as 'start' | 'end'], length, most);
            event.currentTarget.setPointerCapture(event.pointerId);
            stop();
            if (!held) change(from);
            drag.current = { grip, at: now, part: from };
          }}
          onPointerMove={(event) => {
            const now = drag.current;
            if (now) change(movePart(now.part, now.grip, at(event.clientX) - now.at, length, most));
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          <svg
            viewBox={`0 0 ${bars} 100`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full"
          >
            {wave.map((peak, bar) => {
              const kept = ((bar + 0.5) / bars) * length >= part.start && ((bar + 0.5) / bars) * length <= part.end;
              const height = Math.max(3, peak * 92);
              return (
                <rect
                  // biome-ignore lint/suspicious/noArrayIndexKey: a bar is its place in the sound.
                  key={bar}
                  x={bar + 0.2}
                  y={(100 - height) / 2}
                  width={0.6}
                  height={height}
                  className={kept ? 'fill-brand' : 'fill-border-strong'}
                />
              );
            })}
          </svg>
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
      <div className="flex items-center gap-3">
        <Button onClick={listen}>
          <Icon name={playing ? 'pause' : 'play'} />
          {t(playing ? 'Snd_CutStop' : 'Snd_CutListen')}
        </Button>
        <span className="min-w-0 flex-1 text-caption text-text-subtle">{t('Snd_CutHint', most)}</span>
      </div>
    </fieldset>
  );
}
