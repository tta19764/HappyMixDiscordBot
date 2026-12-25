import { type CSSProperties, type PointerEvent, useEffect, useEffectEvent, useRef } from 'react';
import type { CardRest, MemberCardLayout, MemberCardSpot } from '@/api/generated';
import type { Size } from '@/components/crop';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Backdrop, topOf } from './Backdrop';
import type { Backed, Background } from './card';
import { fade, limits, nudge, rests, type Shape, zoomed } from './layout';

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [12, 0],
  ArrowRight: [-12, 0],
  ArrowUp: [0, 12],
  ArrowDown: [0, -12],
};

/** A part of the preview where the picture under it can be dragged and zoomed. */
function Zone({
  label,
  picture,
  spot,
  above = 0,
  onSpot,
  className,
  style,
}: {
  label: string;
  picture: Size | undefined;
  spot: MemberCardSpot;
  /** The picture's frame starts this much higher, as a share of the width: there it shows through the end of the top. */
  above?: number;
  onSpot: (spot: MemberCardSpot) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  // Several moves can come before the page is drawn again.
  const now = useRef(spot);
  useEffect(() => {
    now.current = spot;
  }, [spot]);
  const change = (next: MemberCardSpot) => {
    now.current = next;
    onSpot(next);
  };
  const shift = (dx: number, dy: number) => {
    const shown = box.current?.getBoundingClientRect();
    if (!shown || !picture) return;
    const frame = { width: shown.width, height: shown.height + above * shown.width };
    change(nudge(picture, frame, now.current, dx, dy));
  };
  const wheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    change(zoomed(now.current, Math.exp(-event.deltaY / 600)));
  });
  useEffect(() => {
    const element = box.current;
    // React listens in a way that can't keep the page from scrolling.
    const listen = (event: WheelEvent) => wheel(event);
    element?.addEventListener('wheel', listen, { passive: false });
    return () => element?.removeEventListener('wheel', listen);
  }, []);
  const apart = () => {
    const [one, two] = [...fingers.current.values()];
    return one && two ? Math.hypot(one.x - two.x, one.y - two.y) : 0;
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const last = fingers.current.get(event.pointerId);
    if (!last) return;
    const before = apart();
    const at = { x: event.clientX, y: event.clientY };
    fingers.current.set(event.pointerId, at);
    const after = apart();
    if (before > 0 && after > 0) change(zoomed(now.current, after / before));
    // Two fingers move the picture together, each by half.
    shift((at.x - last.x) / fingers.current.size, (at.y - last.y) / fingers.current.size);
  };
  const release = (event: PointerEvent<HTMLDivElement>) => fingers.current.delete(event.pointerId);
  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the keys move the picture
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        const by = arrows[event.key];
        const zoom = { '+': 1.1, '=': 1.1, '-': 1 / 1.1 }[event.key];
        if (!by && !zoom) return;
        event.preventDefault();
        if (by) shift(...by);
        if (zoom) change(zoomed(now.current, zoom));
      }}
      className={cn(
        'cursor-grab touch-none ring-inset transition-shadow duration-120 hover:ring-2 hover:ring-brand/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand active:cursor-grabbing',
        className,
      )}
      style={style}
    />
  );
}

/** Lies over the preview, so the picture is moved right where it will show. */
export function Placing({
  layout,
  picture,
  onChange,
}: {
  layout: MemberCardLayout;
  picture: Size | undefined;
  onChange: (layout: MemberCardLayout) => void;
}) {
  const t = useText();
  const { rest } = layout;
  return (
    <div className="absolute inset-0 z-10 flex flex-col">
      <Zone
        label={t('Card_DragTop')}
        picture={picture}
        spot={layout.top}
        onSpot={(top) => onChange({ ...layout, top })}
        className={cn(rest === 'whole' ? 'flex-1' : 'w-full shrink-0')}
        style={rest === 'whole' ? undefined : topOf(layout)}
      />
      {rest === 'part' && (
        <Zone
          label={t('Card_DragUnder')}
          picture={picture}
          spot={layout.under}
          above={((1 - fade) * layout.height) / 100}
          onSpot={(under) => onChange({ ...layout, under })}
          className="flex-1"
        />
      )}
    </div>
  );
}

/** What is behind the words, how large and how dark: every choice shows on the preview at once. */
export function PictureTool({
  card,
  picture,
  shape,
  layout,
  onChange,
  onPlace,
  onFollow,
}: {
  card: Backed;
  picture: Background;
  shape: Shape;
  layout: MemberCardLayout;
  onChange: (layout: MemberCardLayout) => void;
  /** Finds the main part of the picture; left out when nobody may look into it. */
  onPlace: (() => void) | undefined;
  /** Lets the big profile follow the mini profile again. */
  onFollow: (() => void) | undefined;
}) {
  const t = useText();
  const { rest, top, under } = layout;
  return (
    <div className="space-y-5">
      <p className="text-small text-text-subtle">{t('Card_ToolHint')}</p>
      {(onPlace || onFollow) && (
        <div className="flex flex-wrap gap-2">
          {onPlace && (
            <Button onClick={onPlace}>
              <Icon name="star" />
              {t('Card_Auto')}
            </Button>
          )}
          {onFollow && <Button onClick={onFollow}>{t('Card_LikeMini')}</Button>}
        </div>
      )}
      <fieldset className="min-w-0">
        <legend className="mb-2 text-small font-medium">{t('Card_Rest')}</legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {rests.map((value) => (
            <RestChoice
              key={value}
              value={value}
              chosen={rest === value}
              onChoose={() => onChange({ ...layout, rest: value })}
              card={card}
              picture={picture}
              shape={shape}
              layout={layout}
            />
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <Range
          label={t('Set_Zoom')}
          limits={limits.zoom}
          scale={100}
          value={top.zoom}
          onChange={(zoom) => onChange({ ...layout, top: { ...top, zoom } })}
        />
        {rest === 'part' && (
          <Range
            label={t('Card_ZoomUnder')}
            limits={limits.zoom}
            scale={100}
            value={under.zoom}
            onChange={(zoom) => onChange({ ...layout, under: { ...under, zoom } })}
          />
        )}
        <Range
          label={t('Card_Height')}
          limits={limits.height}
          value={layout.height}
          onChange={(height) => onChange({ ...layout, height })}
        />
        {rest !== 'none' && (
          <Range
            label={t('Card_Dark')}
            limits={limits.dark}
            value={layout.dark}
            onChange={(dark) => onChange({ ...layout, dark })}
          />
        )}
      </div>
    </div>
  );
}

/** One of the ways to fill the card, shown with their own picture. */
function RestChoice({
  value,
  chosen,
  onChoose,
  card,
  picture,
  shape,
  layout,
}: {
  value: CardRest;
  chosen: boolean;
  onChoose: () => void;
  card: Backed;
  picture: Background;
  shape: Shape;
  layout: MemberCardLayout;
}) {
  const t = useText();
  const name = t(`Card_Rest_${value}`);
  return (
    <label className="relative flex cursor-pointer flex-col overflow-hidden rounded-control border border-border bg-surface transition-colors duration-120 hover:border-border-hover has-checked:border-brand has-checked:ring-1 has-checked:ring-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
      <input
        type="radio"
        name="rest"
        checked={chosen}
        onChange={onChoose}
        aria-label={name}
        className="absolute inset-0 z-1 cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        className={cn('relative isolate block overflow-hidden', shape === 'mini' ? 'aspect-3/4' : 'aspect-2/1')}
      >
        <Backdrop card={{ ...card, layout: { ...layout, rest: value } }} picture={picture} plain="" tall="" />
        <span className="mx-2.5 mt-2 block h-1.5 w-3/5 rounded-full bg-text/80" />
        <span className="mx-2.5 mt-1.5 block h-1.5 w-2/5 rounded-full bg-text/50" />
      </span>
      <span aria-hidden="true" className="block border-t border-border px-2 py-1.5 text-caption font-medium">
        {name}
      </span>
    </label>
  );
}

function Range({
  label,
  limits: [least, most],
  scale = 1,
  value,
  onChange,
}: {
  label: string;
  limits: readonly [number, number];
  /** How many steps make 1. */
  scale?: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid items-center gap-x-4 text-small font-medium sm:grid-cols-[11rem_1fr]">
      {label}
      <input
        type="range"
        min={least * scale}
        max={most * scale}
        value={Math.round(value * scale)}
        onChange={(event) => onChange(Number(event.target.value) / scale)}
        className="min-h-10 w-full accent-brand"
      />
    </label>
  );
}
