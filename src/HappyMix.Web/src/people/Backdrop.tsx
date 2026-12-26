import { type ComponentProps, type CSSProperties, useState } from 'react';
import type { MemberCardLayout, MemberCardPlace, MemberCardSpot } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useStill } from '@/lib/useStill';
import { useServer } from '@/shell/ServerContext';
import { type Backed, type Background, cardFill, cardPicture } from './card';
import { behindWords, fade, type Laid, layoutFor, type Shape } from './layout';

/** The part of a picture that someone chose; it always covers its frame, whatever the shape. */
export const placed = (place?: MemberCardPlace | null): CSSProperties | undefined => {
  if (!place) return undefined;
  const at = `${place.x * 100}% ${place.y * 100}%`;
  return { objectPosition: at, transformOrigin: at, scale: `${place.zoom}` };
};

/** The same as `centred`, worked out by the browser for a frame of any size: the parent is a size container. */
const spotted = ({ x, y, zoom }: MemberCardSpot, ratio: number): CSSProperties => {
  const width = `max(100cqw, 100cqh * ${ratio}) * ${zoom}`;
  const height = `${width} / ${ratio}`;
  return {
    position: 'absolute',
    maxWidth: 'none',
    width: `calc(${width})`,
    height: `calc(${height})`,
    left: `clamp(100cqw - ${width}, 50cqw - ${width} * ${x}, 0px)`,
    top: `clamp(100cqh - ${height}, 50cqh - ${height} * ${y}, 0px)`,
  };
};

/** A picture that may move. With reduced motion only its first frame shows. */
export function MovingPicture({
  src,
  place,
  spot,
  className,
}: Background & {
  /** Goes before the place. */
  spot?: MemberCardSpot;
  className?: string;
}) {
  const still = useStill();
  const [loaded, setLoaded] = useState<HTMLImageElement>();
  const [broken, setBroken] = useState<string>();
  const frame = loaded?.src.endsWith(src) ? loaded : undefined;
  const look = {
    className: cn('block size-full object-cover', className),
    style: !spot
      ? placed(place)
      : frame?.naturalHeight
        ? spotted(spot, frame.naturalWidth / frame.naturalHeight)
        : // Near enough until its shape is known.
          { objectPosition: `${spot.x * 100}% ${spot.y * 100}%` },
  };
  return (
    <>
      <img
        src={src}
        alt=""
        draggable={false}
        // One that is hidden would never load by itself, and its first frame is needed.
        loading={still ? 'eager' : 'lazy'}
        {...look}
        className={cn(look.className, (still || broken === src) && 'hidden')}
        // Removed while the page was open: the colors under it show instead of a broken picture.
        onError={() => setBroken(src)}
        onLoad={({ currentTarget }) => setLoaded(currentTarget)}
      />
      {still && frame && (
        <canvas
          key={src}
          width={frame.naturalWidth}
          height={frame.naturalHeight}
          ref={(canvas) => canvas?.getContext('2d')?.drawImage(frame, 0, 0)}
          {...look}
        />
      )}
    </>
  );
}

/** A picture around its chosen point, in all of the parent. */
const Around = ({ src, spot, blurred }: { src: string; spot: MemberCardSpot; blurred?: boolean }) => (
  // A blurred picture gets clear edges, so they are outside.
  <div className={cn('absolute overflow-hidden [container-type:size]', blurred ? '-inset-6' : 'inset-0')}>
    <MovingPicture src={src} spot={spot} className={cn(blurred && 'blur-[min(4cqw,1rem)]')} />
  </div>
);

/** One picture drawn once or twice, so an ordinary GIF fills a card of any shape. */
function Layers({
  src,
  layout,
  fill,
  height,
}: {
  src: string;
  layout: MemberCardLayout;
  fill: string;
  height: string;
}) {
  const { rest, top, under } = layout;
  const cover = `color-mix(in srgb, var(--hm-surface) ${layout.dark}%, transparent)`;
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-2 overflow-hidden rounded-[inherit] [container-type:size]">
      {rest === 'whole' ? (
        <div className="absolute inset-0" style={{ background: fill }}>
          <Around src={src} spot={top} />
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(transparent calc(${height} * ${fade}), ${cover} ${height})` }}
          />
        </div>
      ) : (
        <>
          {rest !== 'none' && (
            <div
              className="absolute inset-x-0 bottom-0 overflow-hidden"
              style={{ top: `calc(${height} * ${fade})`, background: fill }}
            >
              <Around src={src} spot={rest === 'part' ? under : top} blurred={rest === 'blur'} />
              <div className="absolute inset-0" style={{ background: cover }} />
            </div>
          )}
          <div
            className="absolute inset-x-0 top-0 overflow-hidden"
            style={{
              height,
              background: fill,
              ...(rest !== 'none' && { maskImage: `linear-gradient(#000 ${fade * 100}%, transparent)` }),
            }}
          >
            <Around src={src} spot={top} />
          </div>
        </>
      )}
    </div>
  );
}

/** The big profile gets as wide as the page, so its bright top stops growing at some height. */
const mostRem = (percent: number) => percent * 0.485;
export const topOf = (layout: MemberCardLayout): CSSProperties => ({
  aspectRatio: `100 / ${layout.height}`,
  maxHeight: `${mostRem(layout.height)}rem`,
});

/**
 * The top of a mini profile or a profile: a picture, a GIF or colors. It ends there or goes on behind the whole card, where the
 * words get a tint under them that keeps them easy to read. The card around it is `relative isolate`.
 */
export function Backdrop({
  card,
  picture: unsaved,
  shape = 'mini',
  plain,
  tall,
  low,
}: {
  card: Backed;
  /** One that isn't saved yet, or null for none. */
  picture?: Background | null;
  shape?: Shape;
  /** Classes for the height of the top without a picture, and with one. */
  plain: string;
  tall: string;
  /** The height of `tall` in CSS, for a card where it stays the same whatever they chose. */
  low?: string;
}) {
  const { server } = useServer();
  const picture = unsaved === undefined ? cardPicture(server.id, card) : unsaved;
  const layout = picture && layoutFor(card, shape);
  const top = cn('shrink-0 overflow-hidden', picture ? tall : plain);
  const fill = { background: cardFill(card) };
  if (layout)
    return (
      <>
        <Layers
          src={picture.src}
          layout={layout}
          fill={fill.background}
          height={low ?? `min(${layout.height}cqw, ${mostRem(layout.height)}rem)`}
        />
        {low ? <div className={top} /> : <div className="w-full shrink-0" style={topOf(layout)} />}
      </>
    );
  if (!card.full)
    return (
      <div className={top} style={fill}>
        {picture && <MovingPicture {...picture} />}
      </div>
    );
  return (
    <>
      <div aria-hidden="true" className="absolute inset-0 -z-2 overflow-hidden rounded-[inherit]" style={fill}>
        {picture && <MovingPicture {...picture} />}
        <div className="absolute inset-0 flex flex-col">
          <div className={cn(top, 'bg-linear-to-b from-transparent from-75% to-surface/86')} />
          <div className="flex-1 bg-surface/86" />
        </div>
      </div>
      <div className={top} />
    </>
  );
}

/** For the words of a card with a picture behind them: the faint ones get stronger. */
export const overPicture = (card: Laid, shape: Shape = 'mini'): ComponentProps<'div'>['style'] =>
  behindWords(card, shape)
    ? ({
        '--hm-text-subtle': 'color-mix(in srgb, var(--hm-text) 85%, transparent)',
        '--hm-text-muted': 'color-mix(in srgb, var(--hm-text) 85%, transparent)',
      } as CSSProperties)
    : undefined;
