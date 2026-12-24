import { type ComponentProps, type PointerEvent, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { client } from '@/api/generated/client.gen';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { move, type Placement, place, type Size } from './crop';
import { Icon } from './Icon';
import { Button } from './ui';

interface Chosen {
  bitmap: ImageBitmap;
  at: Placement;
}

/** A new picture with the part of it that shows, or the saved one taken away. */
export type Picture = Chosen | 'removed';

/** Choosing a picture and the part of it that shows. Nothing is sent until the page saves. */
export function PicturePicker({
  frame,
  title,
  hint,
  shape,
  samples = [],
  saved,
  picture,
  onChange,
}: {
  frame: Size;
  title: TextKey;
  hint: TextKey;
  /** Classes for the size and shape it is edited in. */
  shape: string;
  /** Where else it shows: classes and a name. */
  samples?: readonly (readonly [string, TextKey])[];
  saved: string | null;
  picture: Picture | undefined;
  onChange: (picture: Picture | undefined) => void;
}) {
  const t = useText();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange({ bitmap: await createImageBitmap(file), at: { zoom: 1, x: 0.5, y: 0.5 } });
    } catch {
      toast.error(t('Set_NotPicture'));
    }
  };
  const editing = picture && picture !== 'removed' ? picture : undefined;
  const shown = editing || (saved && picture !== 'removed');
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
      <legend className="font-medium">{t(title)}</legend>
      <p className="mb-3 text-small text-text-subtle">{t(hint)}</p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={`${t('Set_Choose')}: ${t(title)}`}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {editing ? (
        <Cropper frame={frame} shape={shape} samples={samples} picture={editing} onChange={onChange} />
      ) : shown && saved ? (
        <img src={saved} alt={t(title)} className={cn('rounded-card object-cover', shape)} />
      ) : (
        <button
          type="button"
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
      {(shown || picture === 'removed') && (
        <div className="mt-3 flex flex-wrap gap-2">
          {shown && <Button onClick={() => input.current?.click()}>{t('Set_Another')}</Button>}
          {picture && saved ? (
            <Button onClick={() => onChange(undefined)}>{t('Set_Keep')}</Button>
          ) : (
            <Button className="text-danger" onClick={() => onChange(saved ? 'removed' : undefined)}>
              {t('Watch_Remove')}
            </Button>
          )}
        </div>
      )}
    </fieldset>
  );
}

function draw(canvas: HTMLCanvasElement, frame: Size, { bitmap, at }: Chosen) {
  const { left, top, width, height } = place(bitmap, frame, at);
  const context = canvas.getContext('2d');
  context?.clearRect(0, 0, frame.width, frame.height);
  context?.drawImage(bitmap, left, top, width, height);
}

/** The chosen part of a picture, before it is saved. */
export function PictureCanvas({
  frame,
  picture,
  className,
  ...props
}: { frame: Size; picture: Chosen } & ComponentProps<'canvas'>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) draw(canvas.current, frame, picture);
  }, [frame, picture]);
  return (
    <canvas
      ref={canvas}
      width={frame.width}
      height={frame.height}
      className={cn('object-cover', className)}
      {...props}
    />
  );
}

function Cropper({
  frame,
  shape,
  samples,
  picture,
  onChange,
}: {
  frame: Size;
  shape: string;
  samples: readonly (readonly [string, TextKey])[];
  picture: Chosen;
  onChange: (picture: Picture) => void;
}) {
  const t = useText();
  const { bitmap, at } = picture;
  const shift = (dx: number, dy: number) => onChange({ bitmap, at: move(bitmap, frame, at, dx, dy) });
  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const scale = frame.width / event.currentTarget.clientWidth;
    shift(event.movementX * scale, event.movementY * scale);
  };
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [30, 0],
    ArrowRight: [-30, 0],
    ArrowUp: [0, 30],
    ArrowDown: [0, -30],
  };
  return (
    <div className="space-y-4">
      <PictureCanvas
        frame={frame}
        picture={picture}
        role="img"
        aria-label={t('Set_MoveHint')}
        tabIndex={0}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onKeyDown={(event) => {
          const by = arrows[event.key];
          if (!by) return;
          event.preventDefault();
          shift(...by);
        }}
        className={cn('cursor-grab touch-none rounded-card bg-surface-2 active:cursor-grabbing', shape)}
      />
      <p className="text-small text-text-subtle">{t('Set_MoveHint')}</p>
      <label className="flex max-w-xl items-center gap-3 text-small font-medium">
        {t('Set_Zoom')}
        <input
          type="range"
          min={100}
          max={300}
          value={at.zoom * 100}
          onChange={(event) => onChange({ bitmap, at: { ...at, zoom: Number(event.target.value) / 100 } })}
          className="min-h-10 flex-1 accent-brand"
        />
      </label>
      {samples.length > 0 && (
        <div aria-hidden="true" className="flex flex-wrap items-end gap-4 text-caption text-text-subtle">
          {samples.map(([look, label]) => (
            <figure key={label} className={cn(look.includes('w-full') && 'flex-1 basis-60')}>
              <PictureCanvas frame={frame} picture={picture} className={cn('rounded-[6px]', look)} />
              <figcaption className="mt-1.5">{t(label)}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

/** Sends only the chosen part. */
export async function upload(url: string, frame: Size, picture: Chosen) {
  const canvas = Object.assign(document.createElement('canvas'), { width: frame.width, height: frame.height });
  draw(canvas, frame, picture);
  // A browser that can't write WebP gives a PNG instead.
  const body = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9));
  await client.put({
    url,
    body,
    bodySerializer: null,
    headers: { 'Content-Type': body?.type ?? 'image/webp' },
    throwOnError: true,
  });
}
