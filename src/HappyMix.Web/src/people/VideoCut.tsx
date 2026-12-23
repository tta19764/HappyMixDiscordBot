import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Sheet } from '@/components/Sheet';
import { Button, Skeleton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { firstPart, type Part } from '@/settings/cut';
import { PartTrack } from '@/settings/PartTrack';
import { drawStrip, longest, movingPicture, openVideo } from './video';

/** Asks which seconds of a video to keep and makes a moving picture of them. */
export default function VideoCut({
  file,
  megabytes,
  onDone,
  onClose,
}: {
  file: File;
  megabytes: number;
  onDone: (picture: File) => void;
  onClose: () => void;
}) {
  const t = useText();
  const shown = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLCanvasElement>(null);
  const work = useRef<AbortController>(null);
  const [src, setSrc] = useState<string>();
  const [video, setVideo] = useState<HTMLVideoElement | 'unknown'>();
  const [part, setPart] = useState<Part>({ start: 0, end: 0 });
  const [done, setDone] = useState<number>();

  useEffect(() => {
    const url = URL.createObjectURL(file);
    let left = false;
    setSrc(url);
    openVideo(url).then(
      (opened) => {
        if (left) return;
        setPart(firstPart(opened.duration, longest));
        setVideo(opened);
      },
      () => !left && setVideo('unknown'),
    );
    return () => {
      left = true;
      work.current?.abort();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const ready = typeof video === 'object' ? video : undefined;
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (ready && strip.current)
      void drawStrip(ready, strip.current).then(
        () => setDrawn(true),
        () => setDrawn(true),
      );
  }, [ready]);

  const change = (next: Part) => {
    // The picture follows the edge that moves.
    if (shown.current)
      shown.current.currentTime = next.start === part.start ? Math.max(next.start, next.end - 0.5) : next.start;
    setPart(next);
  };
  const make = async () => {
    if (!ready) return;
    const working = new AbortController();
    work.current = working;
    setDone(0);
    try {
      const picture = await movingPicture(ready, part, megabytes * 1024 * 1024, working.signal, setDone);
      if (picture) onDone(new File([picture], file.name, { type: picture.type }));
      else toast.error(t('Card_TooLarge', megabytes));
    } catch {
      if (!working.signal.aborted) toast.error(t('Vid_Unknown'));
    } finally {
      if (!working.signal.aborted) setDone(undefined);
    }
  };
  const making = done !== undefined;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('Vid_Title')}
      description={t('Vid_Lead')}
      footer={
        <div className="flex gap-2">
          <Button
            variant="primary"
            busy={making}
            disabled={!ready || !drawn}
            onClick={() => void make()}
            className="flex-1 tabular-nums"
          >
            {making ? t('Vid_Working', Math.round(done * 100)) : t('Vid_Use')}
          </Button>
          <Button onClick={onClose}>{t('Cancel')}</Button>
        </div>
      }
    >
      {video === 'unknown' ? (
        <p role="status" className="rounded-card border border-border bg-sunken p-3 text-small text-text-muted">
          {t('Vid_Unknown')}
        </p>
      ) : (
        <div className="space-y-4" inert={making}>
          {ready ? (
            <video
              ref={shown}
              src={src}
              muted
              autoPlay
              playsInline
              aria-label={t('Vid_Preview')}
              className="max-h-64 w-full rounded-card bg-surface-2 object-contain"
              onTimeUpdate={({ currentTarget: playing }) => {
                if (playing.currentTime < part.end && playing.currentTime >= part.start - 0.1) return;
                playing.currentTime = part.start;
                void playing.play().catch(() => {});
              }}
              onEnded={({ currentTarget: playing }) => {
                playing.currentTime = part.start;
                void playing.play().catch(() => {});
              }}
            />
          ) : (
            <Skeleton className="h-64" />
          )}
          {ready && (
            <PartTrack
              title={t('Vid_Part')}
              part={part}
              length={ready.duration}
              most={longest}
              jump
              strip={
                <canvas
                  ref={strip}
                  width={640}
                  height={128}
                  className="pointer-events-none absolute inset-0 size-full rounded-control bg-surface-2"
                />
              }
              onChange={change}
            >
              <p className="text-caption text-text-subtle">{t('Snd_CutHint', longest)}</p>
            </PartTrack>
          )}
        </div>
      )}
    </Sheet>
  );
}
