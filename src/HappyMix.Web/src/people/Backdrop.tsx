import { type ComponentProps, type CSSProperties, useState } from 'react';
import type { MemberCardPlace } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useStill } from '@/lib/useStill';
import { useServer } from '@/shell/ServerContext';
import { type Backed, type Background, cardFill, cardPicture } from './card';

/** The part of a picture that someone chose; it always covers its frame, whatever the shape. */
export const placed = (place?: MemberCardPlace | null): CSSProperties | undefined => {
  if (!place) return undefined;
  const at = `${place.x * 100}% ${place.y * 100}%`;
  return { objectPosition: at, transformOrigin: at, scale: `${place.zoom}` };
};

/** A picture that may move. With reduced motion only its first frame shows. */
export function MovingPicture({
  src,
  place,
  className,
  onSize,
}: Background & { className?: string; onSize?: (size: { width: number; height: number }) => void }) {
  const still = useStill();
  const [loaded, setLoaded] = useState<HTMLImageElement>();
  const [broken, setBroken] = useState<string>();
  const look = { className: cn('block size-full object-cover', className), style: placed(place) };
  const frame = loaded?.src.endsWith(src) ? loaded : undefined;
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
        onLoad={({ currentTarget: image }) => {
          setLoaded(image);
          onSize?.({ width: image.naturalWidth, height: image.naturalHeight });
        }}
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

/**
 * The top of a mini profile or a profile: a picture, a GIF or colors. It ends there or goes on behind the whole card, where the
 * words get a tint under them that keeps them easy to read. The card around it is `relative isolate`.
 */
export function Backdrop({
  card,
  picture: unsaved,
  plain,
  tall,
}: {
  card: Backed;
  /** One that isn't saved yet, or null for none. */
  picture?: Background | null;
  /** Classes for the height of the top without a picture, and with one. */
  plain: string;
  tall: string;
}) {
  const { server } = useServer();
  const picture = unsaved === undefined ? cardPicture(server.id, card) : unsaved;
  const top = cn('shrink-0 overflow-hidden', picture ? tall : plain);
  const fill = { background: cardFill(card) };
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
export const overPicture = (card: Pick<Backed, 'full'>): ComponentProps<'div'>['style'] =>
  card.full
    ? ({
        '--hm-text-subtle': 'color-mix(in srgb, var(--hm-text) 85%, transparent)',
        '--hm-text-muted': 'color-mix(in srgb, var(--hm-text) 85%, transparent)',
      } as CSSProperties)
    : undefined;
