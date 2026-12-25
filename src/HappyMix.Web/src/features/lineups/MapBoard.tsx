import { type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LineupMap, LineupPosition, MapZone, ShapePoint } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { zoneLooks } from '../names';
import { layered, middle, type Named, placeNames, polygon, zones } from './shapes';

const steps = [1, 1.5, 2.25, 3.4];
const sizes = { held: { letter: 7, around: 26, height: 30 }, other: { letter: 6.2, around: 8, height: 17 } };

/** Something that always stands on its spot, such as a button. */
export interface Held extends Named {
  node: ReactNode;
}

/**
 * The map's picture with things drawn over it, to zoom and to drag; points are parts of its width and height. Names of
 * spots show where they fit.
 */
export function MapBoard({
  map,
  children,
  over,
  held = [],
  named = [],
  chosen,
  faded,
  onPress,
  onDraw,
}: {
  map: LineupMap;
  /** Shapes, in a box of 100 by 100. */
  children?: ReactNode;
  /** Placed in percent. */
  over?: ReactNode;
  held?: Held[];
  named?: LineupPosition[];
  /** Its name always shows, and the map moves to it. */
  chosen?: string | undefined;
  faded?: boolean;
  onPress?: (point: ShapePoint) => void;
  /** Where the pointer went down and up. */
  onDraw?: ((from: ShapePoint, to: ShapePoint) => void) | undefined;
}) {
  const t = useText();
  const frame = useRef<HTMLDivElement>(null);
  const grab = useRef<{ x: number; y: number; left: number; top: number; from: ShapePoint; moved: boolean }>(undefined);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState<number>();
  const [step, setStep] = useState(0);
  const zoom = steps[step] ?? 1;
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => setWidth(element.clientWidth));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  // The middle of what is seen stays in the middle.
  const before = useRef(zoom);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || before.current === zoom) return;
    const grown = zoom / before.current;
    element.scrollLeft = (element.scrollLeft + element.clientWidth / 2) * grown - element.clientWidth / 2;
    element.scrollTop = (element.scrollTop + element.clientHeight / 2) * grown - element.clientHeight / 2;
    before.current = zoom;
  }, [zoom]);
  // A spot chosen in a list may be outside of what is seen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another spot moves the map.
  useEffect(() => {
    const element = frame.current;
    const shape = map.positions.find(({ name }) => name === chosen)?.shape ?? [];
    if (!element || zoom === 1 || shape.length === 0) return;
    const { x, y } = middle(shape);
    const [left, top] = [x * element.scrollWidth, y * element.scrollHeight];
    const seen =
      left > element.scrollLeft + 20 &&
      left < element.scrollLeft + element.clientWidth - 20 &&
      top > element.scrollTop + 20 &&
      top < element.scrollTop + element.clientHeight - 20;
    if (!seen) element.scrollTo({ left: left - element.clientWidth / 2, top: top - element.clientHeight / 2 });
  }, [chosen]);
  const names =
    width > 0 && ratio
      ? placeNames<Named & { node?: ReactNode }>(
          held,
          named,
          { width: width * zoom, height: (width * zoom) / ratio },
          sizes,
          chosen,
        )
      : [];

  const at = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    const part = (value: number) => Math.min(1, Math.max(0, value));
    return { x: part((event.clientX - box.left) / box.width), y: part((event.clientY - box.top) / box.height) };
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !frame.current) return;
    if (onDraw) event.currentTarget.setPointerCapture(event.pointerId);
    const { scrollLeft: left, scrollTop: top } = frame.current;
    grab.current = { x: event.clientX, y: event.clientY, left, top, from: at(event), moved: false };
  };
  // Fingers scroll by themselves; a mouse drags.
  const move = (event: PointerEvent) => {
    const start = grab.current;
    if (!start || onDraw || !frame.current || event.buttons === 0) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (Math.abs(x) + Math.abs(y) > 5) start.moved = true;
    if (!start.moved || event.pointerType !== 'mouse') return;
    frame.current.scrollLeft = start.left - x;
    frame.current.scrollTop = start.top - y;
  };
  const up = (event: PointerEvent) => {
    const start = grab.current;
    grab.current = undefined;
    if (!start) return;
    if (onDraw) onDraw(start.from, at(event));
    else if (!start.moved) onPress?.(at(event));
  };
  const seen = zones.filter((zone) => map.positions.some((spot) => spot.zone === zone && spot.shape.length > 0));
  return (
    <div className="mx-auto max-w-180">
      <div className="mb-2 flex items-center gap-3">
        <ul className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1 text-small text-text-muted">
          {seen.map((zone) => (
            <li key={zone} className="flex items-center gap-1.5">
              <ZoneDot zone={zone} />
              {t(zoneLooks[zone][0])}
            </li>
          ))}
        </ul>
        <IconButton label={t('Ph_ZoomOut')} disabled={step === 0} onClick={() => setStep(step - 1)}>
          <Icon name="minus" />
        </IconButton>
        <IconButton label={t('Ph_ZoomIn')} disabled={step === steps.length - 1} onClick={() => setStep(step + 1)}>
          <Icon name="plus" />
        </IconButton>
      </div>
      <div
        ref={frame}
        style={{ aspectRatio: ratio }}
        className={cn(
          'no-scrollbar rounded-card border border-border-strong bg-sunken select-none',
          step === 0 ? 'overflow-hidden' : 'overflow-auto overscroll-contain',
        )}
      >
        <div
          style={{ width: `${zoom * 100}%` }}
          // Drawing on a phone must not scroll the page.
          className={cn(
            'relative',
            onDraw
              ? 'cursor-crosshair touch-none'
              : step > 0
                ? 'cursor-grab active:cursor-grabbing'
                : onPress && 'cursor-pointer',
          )}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            grab.current = undefined;
          }}
        >
          <img
            src={map.imageUrl ?? ''}
            alt={map.name}
            draggable={false}
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
              naturalHeight > 0 && setRatio(naturalWidth / naturalHeight)
            }
            className="block w-full"
          />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full"
          >
            {children}
          </svg>
          {names.map(({ name, label, x, y, node }) => (
            <span
              key={name}
              data-spot={name}
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              // A button on the map is not also a press on what is under it.
              onPointerDown={node ? (event) => event.stopPropagation() : undefined}
              className={cn(
                'absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap',
                node
                  ? 'z-1'
                  : 'pointer-events-none rounded-[3px] bg-black/65 px-1 text-[0.6875rem]/4 font-medium text-white',
                !node && name === chosen && 'z-1 bg-black ring-1 ring-white',
                faded && 'opacity-50',
              )}
            >
              {node ?? label}
            </span>
          ))}
          {over}
        </div>
      </div>
    </div>
  );
}

/** The part of the map by color; its name always stands beside it. */
export const ZoneDot = ({ zone }: { zone: MapZone }) => (
  <span
    aria-hidden="true"
    style={{ backgroundColor: zoneLooks[zone][1] }}
    className="size-2.5 shrink-0 rounded-[2px] ring-1 ring-black/40"
  />
);

const looks = {
  /** How much of the color fills it, and how thick its line is. */
  plain: [0.16, 1.25],
  busy: [0.42, 2],
  faint: [0.05, 1],
  chosen: [0.3, 3],
  from: [0.12, 2],
} as const;

/** The colors stay the same in every theme, because the pictures do. */
export function MapShape({
  points,
  look,
  zone = null,
}: {
  points: ShapePoint[];
  look: keyof typeof looks;
  zone?: MapZone | null;
}) {
  const color = zone && look !== 'chosen' && look !== 'from' ? zoneLooks[zone][1] : '#ffffff';
  const [fill, line] = looks[look];
  return (
    <polygon
      points={polygon(points)}
      vectorEffect="non-scaling-stroke"
      fill={color}
      fillOpacity={fill}
      stroke={color}
      strokeOpacity={look === 'faint' ? 0.5 : 1}
      strokeWidth={line}
      strokeDasharray={look === 'from' ? '5 4' : undefined}
      className="transition-[fill-opacity,stroke-width] duration-180"
    />
  );
}

/** Every spot in the color of its part of the map. */
export const AllShapes = ({
  positions,
  look,
}: {
  positions: LineupPosition[];
  look: (position: LineupPosition) => keyof typeof looks;
}) =>
  layered(positions).map((position) => (
    <MapShape key={position.name} points={position.shape} zone={position.zone} look={look(position)} />
  ));

/** From where it is thrown to where it lands. */
export function Throw({ from, to }: { from: ShapePoint[]; to: ShapePoint[] }) {
  if (from.length === 0 || to.length === 0) return null;
  const [start, end] = [middle(from), middle(to)];
  return (
    <path
      key={`${start.x}-${start.y}-${end.x}-${end.y}`}
      d={`M${start.x * 100} ${start.y * 100}Q${(start.x + end.x) * 50} ${(start.y + end.y) * 50 - 12} ${end.x * 100} ${end.y * 100}`}
      vectorEffect="non-scaling-stroke"
      strokeLinecap="round"
      className="throw-in fill-none stroke-white stroke-3"
    />
  );
}
