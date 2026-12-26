import type { MemberCardLayout, MemberCardPlace, MemberCardSpot } from '@/api/generated';
import type { Size } from '@/components/crop';

/** The mini profile, and the big one at the top of someone's page. */
export type Shape = 'mini' | 'wide';

/** Everything that decides how a picture fills a card. */
export interface Laid {
  full: boolean;
  place: MemberCardPlace | null;
  layout: MemberCardLayout | null;
  /** The list of members leaves it out. */
  wide?: MemberCardLayout | null;
}

export const rests = ['part', 'blur', 'whole', 'none'] as const;
/** The bright top ends softly: it fades over its last part, where what is behind the words starts. */
export const fade = 0.78;
export const limits = { zoom: [1, 4], height: [20, 100], dark: [40, 95] } as const;
const wideHeight = 33;
const middle: MemberCardSpot = { x: 0.5, y: 0.5, zoom: 1 };

export const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

/** How the picture fills this card; null for choices made before there were layouts. The big profile follows the small one. */
export const layoutFor = ({ layout, wide }: Laid, shape: Shape): MemberCardLayout | null =>
  shape === 'mini' ? layout : (wide ?? (layout && { ...layout, height: wideHeight }));

/** Whether the words of the card have a picture behind them. */
export const behindWords = (card: Laid, shape: Shape) => {
  const layout = layoutFor(card, shape);
  return layout ? layout.rest !== 'none' : card.full;
};

const drawn = (picture: Size, frame: Size, zoom: number): Size => {
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height) * zoom;
  return { width: picture.width * scale, height: picture.height * scale };
};

/** Where a picture is drawn to cover the frame, with the point as near to the middle as it can be. */
export function centred(picture: Size, frame: Size, { x, y, zoom }: MemberCardSpot) {
  const { width, height } = drawn(picture, frame, zoom);
  return {
    left: within(frame.width / 2 - width * x, frame.width - width, 0),
    top: within(frame.height / 2 - height * y, frame.height - height, 0),
    width,
    height,
  };
}

/** The point after dragging the picture. It stays where the frame can show it, so dragging back answers at once. */
export function nudge(picture: Size, frame: Size, spot: MemberCardSpot, dx: number, dy: number): MemberCardSpot {
  const { width, height } = drawn(picture, frame, spot.zoom);
  const along = (at: number, by: number, whole: number, shown: number) => {
    const edge = shown / whole / 2;
    // Nothing to move along this side: the point is kept for frames of another shape.
    return whole - shown < 1 ? at : within(within(at, edge, 1 - edge) - by / whole, edge, 1 - edge);
  };
  return { ...spot, x: along(spot.x, dx, width, frame.width), y: along(spot.y, dy, height, frame.height) };
}

export const zoomed = (spot: MemberCardSpot, by: number): MemberCardSpot => ({
  ...spot,
  zoom: Math.round(within(spot.zoom * by, ...limits.zoom) * 100) / 100,
});

/** A layout that looks like the older choices, to go on from. */
export function fromOlder({ full, place }: Pick<Laid, 'full' | 'place'>, picture?: Size): MemberCardLayout {
  const top = { ...middle, ...place };
  if (place && picture) {
    // Older choices tell a share of the part that doesn't fit.
    const frame = full ? { width: 320, height: 480 } : { width: 300, height: 100 };
    const { width, height } = drawn(picture, frame, place.zoom);
    top.x = (place.x * (width - frame.width) + frame.width / 2) / width;
    top.y = (place.y * (height - frame.height) + frame.height / 2) / height;
  }
  return { rest: full ? 'whole' : 'none', top, under: { ...top, zoom: 1 }, height: 33, dark: 86 };
}

/** The first try for a new picture. What was chosen before about the rest of the card stays. */
export function suggest(point: { x: number; y: number }, picture: Size, before?: MemberCardLayout | null) {
  // A tall picture was mostly made for the whole mini profile: it goes on behind the words, and its top stays at the top.
  const made = picture.width < picture.height * 0.8;
  const spot = { x: point.x, y: made ? 0 : point.y, zoom: 1 };
  const next = { rest: 'part', height: 50, dark: 75, ...before, top: spot, under: spot } satisfies MemberCardLayout;
  return made ? { ...next, rest: 'whole' as const } : next;
}

/** The choices with another layout. The older fields are kept near to it for apps that don't know layouts yet. */
export function withLayout<T extends Partial<Laid>>(
  choices: T,
  shape: Shape,
  next: MemberCardLayout,
  mini: MemberCardLayout,
) {
  const layout = shape === 'mini' ? next : mini;
  const { x, y, zoom } = layout.top;
  return {
    ...choices,
    full: layout.rest !== 'none',
    place: { x, y, zoom: Math.min(3, zoom) },
    layout,
    ...(shape === 'wide' && { wide: next }),
  };
}

/** The middle of the part with the most details, which is mostly a face or a figure. Takes the colors of a small copy. */
export function busiest(pixels: ArrayLike<number>, width: number, height: number) {
  const light = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    return (pixels[at] ?? 0) * 0.3 + (pixels[at + 1] ?? 0) * 0.6 + (pixels[at + 2] ?? 0) * 0.1;
  };
  const detail = (x: number, y: number) =>
    x === 0 || y === 0 ? 0 : Math.abs(light(x, y) - light(x - 1, y)) + Math.abs(light(x, y) - light(x, y - 1));
  const box = { width: Math.max(1, Math.round(width * 0.4)), height: Math.max(1, Math.round(height * 0.6)) };
  let best = { score: 0, x: 0.5, y: 0.5 };
  for (let top = 0; top <= height - box.height; top += 2)
    for (let left = 0; left <= width - box.width; left += 2) {
      let [sum, acrossSum, downSum] = [0, 0, 0];
      for (let y = top; y < top + box.height; y++)
        for (let x = left; x < left + box.width; x++) {
          const value = detail(x, y);
          sum += value;
          acrossSum += value * (x + 0.5);
          downSum += value * (y + 0.5);
        }
      // People mostly stand in the middle.
      const score = sum * (1 - 0.6 * Math.abs((left + box.width / 2) / width - 0.5));
      if (score > best.score) best = { score, x: acrossSum / sum / width, y: downSum / sum / height };
    }
  return { x: best.x, y: best.y };
}
