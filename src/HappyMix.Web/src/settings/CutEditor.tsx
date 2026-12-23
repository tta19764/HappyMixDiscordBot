import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Button, Skeleton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { firstPart, type Part, peaks } from './cut';
import { PartTrack } from './PartTrack';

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
  const [sound, setSound] = useState<AudioBuffer | 'loading' | 'unknown'>('loading');
  const [part, setPart] = useState<Part>({ start: 0, end: 0 });
  const [playing, setPlaying] = useState(false);
  const player = useRef<AudioBufferSourceNode>(null);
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
  return (
    <PartTrack
      title={t('Snd_Cut')}
      part={part}
      length={length}
      most={most}
      onChange={(next) => {
        stop();
        change(next);
      }}
      strip={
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
      }
    >
      <div className="flex items-center gap-3">
        <Button onClick={listen}>
          <Icon name={playing ? 'pause' : 'play'} />
          {t(playing ? 'Snd_CutStop' : 'Snd_CutListen')}
        </Button>
        <span className="min-w-0 flex-1 text-caption text-text-subtle">{t('Snd_CutHint', most)}</span>
      </div>
    </PartTrack>
  );
}
