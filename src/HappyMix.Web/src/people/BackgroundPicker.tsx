import { lazy, type PointerEvent, Suspense, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { MemberCardPlace, MemberCardRules } from '@/api/generated';
import { client } from '@/api/generated/client.gen';
import { move, type Size } from '@/components/crop';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { type Background, MovingPicture } from './Backdrop';
import { isVideo } from './video';

const VideoCut = lazy(() => import('./VideoCut'));

/** A file that isn't sent yet, or the saved picture taken away. */
export type Chosen = { file: Blob; url: string } | 'removed';

const middle: MemberCardPlace = { x: 0.5, y: 0.5, zoom: 1 };
const megabyte = 1024 * 1024;

/** Whether a file is a GIF or a WebP with several pictures. */
export async function moves(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 21).arrayBuffer());
  const text = String.fromCharCode(...head);
  return text.startsWith('GIF8') || (text.slice(8, 16) === 'WEBPVP8X' && ((head[20] ?? 0) & 2) !== 0);
}

/** A still picture, not larger than it can show. */
export async function flat(file: Blob) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), {
    width: Math.max(1, Math.round(bitmap.width * scale)),
    height: Math.max(1, Math.round(bitmap.height * scale)),
  });
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // A browser that can't write WebP gives a PNG instead.
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.88));
  if (!blob) throw new Error('No picture');
  return blob;
}

/** Sends the file as it is: which part shows is saved with the other choices, so a GIF keeps moving. */
export const sendBackground = (server: string, file: Blob) =>
  client.put({
    url: `/api/v1/servers/${server}/card/picture`,
    body: file,
    bodySerializer: null,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    throwOnError: true,
  });

/** One's own picture or GIF and the part of it that shows. */
export function BackgroundPicker({
  rules,
  saved,
  chosen,
  place,
  onChoose,
  onPlace,
}: {
  rules: MemberCardRules;
  saved: Background | null;
  chosen: Chosen | undefined;
  place: MemberCardPlace | null;
  onChoose: (chosen: Chosen | undefined) => void;
  onPlace: (place: MemberCardPlace) => void;
}) {
  const t = useText();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [video, setVideo] = useState<File>();
  const choose = async (file: File | undefined) => {
    if (!file) return;
    if (isVideo(file)) {
      if (rules.movingPictures) setVideo(file);
      else toast.error(t('Card_MovingOff'));
      return;
    }
    setReading(true);
    try {
      const moving = await moves(file);
      if (moving && rules.movingPictures && file.size > rules.megabytes * megabyte) {
        toast.error(t('Card_TooLarge', rules.megabytes));
        return;
      }
      if (moving && !rules.movingPictures) toast(t('Card_StillOnly'));
      // Opening it also tells whether it is a picture at all.
      const still = await flat(file);
      const kept = moving && rules.movingPictures ? file : still;
      onChoose({ file: kept, url: URL.createObjectURL(kept) });
    } catch {
      toast.error(t('Set_NotPicture'));
    } finally {
      setReading(false);
    }
  };
  const src = chosen ? (chosen === 'removed' ? undefined : chosen.url) : saved?.src;
  return (
    <fieldset
      className="min-w-0"
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        void choose(event.dataTransfer.files[0]);
      }}
    >
      <legend className="font-medium">{t('Set_Background')}</legend>
      <p className="mb-3 text-small text-text-subtle">
        {rules.movingPictures ? t('Card_MovingHint', rules.megabytes) : t('Card_PictureHint')}
      </p>
      <input
        ref={input}
        type="file"
        accept={rules.movingPictures ? 'image/*,video/*' : 'image/*'}
        className="hidden"
        aria-label={`${t('Set_Choose')}: ${t('Set_Background')}`}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {src ? (
        <Mover src={src} place={place ?? middle} onPlace={onPlace} />
      ) : (
        <button
          type="button"
          aria-busy={reading}
          onClick={() => input.current?.click()}
          className={cn(
            'grid w-full justify-items-center gap-1.5 rounded-card border-[1.5px] border-dashed border-border-strong bg-sunken px-4 py-9 text-center transition-colors duration-120 hover:border-brand hover:bg-hover',
            over && 'border-brand bg-hover',
          )}
        >
          <Icon name="up" className="size-6" />
          <span className="font-semibold">{t('Set_Drop')}</span>
          <span className="text-small text-text-subtle">{t('Set_DropHint')}</span>
        </button>
      )}
      {(src || chosen) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {src && (
            <Button busy={reading} onClick={() => input.current?.click()}>
              {t('Set_Another')}
            </Button>
          )}
          {chosen && saved ? (
            <Button onClick={() => onChoose(undefined)}>{t('Set_Keep')}</Button>
          ) : (
            <Button className="text-danger" onClick={() => onChoose(saved ? 'removed' : undefined)}>
              {t('Watch_Remove')}
            </Button>
          )}
        </div>
      )}
      {video && (
        <Suspense>
          <VideoCut
            file={video}
            megabytes={rules.megabytes}
            onClose={() => setVideo(undefined)}
            onDone={(picture) => {
              setVideo(undefined);
              void choose(picture);
            }}
          />
        </Suspense>
      )}
    </fieldset>
  );
}

function Mover({
  src,
  place,
  onPlace,
}: {
  src: string;
  place: MemberCardPlace;
  onPlace: (place: MemberCardPlace) => void;
}) {
  const t = useText();
  const [size, setSize] = useState<Size>();
  const shift = (frame: Element, dx: number, dy: number) =>
    size && onPlace(move(size, { width: frame.clientWidth, height: frame.clientHeight }, place, dx, dy));
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      shift(event.currentTarget, event.movementX, event.movementY);
  };
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [12, 0],
    ArrowRight: [-12, 0],
    ArrowUp: [0, 12],
    ArrowDown: [0, -12],
  };
  return (
    <div className="space-y-3">
      <div
        role="img"
        aria-label={t('Set_MoveHint')}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the picture
        tabIndex={0}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onKeyDown={(event) => {
          const by = arrows[event.key];
          if (!by) return;
          event.preventDefault();
          shift(event.currentTarget, ...by);
        }}
        className="aspect-3/1 w-full cursor-grab touch-none overflow-hidden rounded-card bg-surface-2 active:cursor-grabbing"
      >
        <MovingPicture src={src} place={place} onSize={setSize} />
      </div>
      <p className="text-small text-text-subtle">{t('Set_MoveHint')}</p>
      <label className="flex items-center gap-3 text-small font-medium">
        {t('Set_Zoom')}
        <input
          type="range"
          min={100}
          max={300}
          value={place.zoom * 100}
          onChange={(event) => onPlace({ ...place, zoom: Number(event.target.value) / 100 })}
          className="min-h-10 flex-1 accent-brand"
        />
      </label>
    </div>
  );
}
