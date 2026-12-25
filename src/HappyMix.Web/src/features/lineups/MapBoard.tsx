import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { LineupMap, LineupPosition, MapZone, ShapePoint } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { zoneLooks } from '../names';
import { layered, middle, type Named, placeNames, polygon, zones } from './shapes';
import { dragged, kept, most, placed, roughly, showing, type View, whole, zoomed } from './view';

const sizes = { held: { letter: 7, around: 26, height: 30 }, other: { letter: 6.2, around: 8, height: 17 } };
/** Milliseconds between two presses that are one double press, or between two turns of one wheel. */
const quick = 320;

/** Something that always stands on its spot, such as a button. */
export interface Held extends Named {
  node: ReactNode;
}

/**
 * The map's picture with things drawn over it; points are parts of its width and height. It zooms with the wheel, two
 * fingers, a double press and buttons, and drags when it is bigger than its frame. Names of spots show where they fit.
 */
export function MapBoard({
  map,
  children,
  over,
  held = [],
  named = [],
  chosen,
  focus,
  faded,
  above,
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
  /** Its name always shows. */
  chosen?: string | undefined;
  /** The map goes to these points, and back to all of it without them. */
  focus?: ShapePoint[] | undefined;
  faded?: boolean;
  /** Beside the zoom buttons; which color is which part of the map without it. */
  above?: ReactNode;
  onPress?: (point: ShapePoint) => void;
  /** Where the pointer went down and up. */
  onDraw?: ((from: ShapePoint, to: ShapePoint) => void) | undefined;
}) {
  const t = useText();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState<number>();
  const [view, setView] = useState(whole);
  const [smooth, setSmooth] = useState(false);
  /** The newest view, before it is drawn. */
  const now = useRef(view);
  const go = (next: View, smoothly = true) => {
    now.current = kept(next);
    setSmooth(smoothly);
    setView(now.current);
  };
  const goTo = useRef(go);
  goTo.current = go;

  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => setWidth(element.clientWidth));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  const wanted = polygon(focus ?? []);
  const went = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only other points move the map.
  useEffect(() => {
    if (focus && wanted) goTo.current(showing(now.current, focus));
    else if (went.current) goTo.current(whole);
    went.current = !!wanted;
  }, [wanted]);

  // Going through the buttons with the keyboard brings them into the frame.
  const spots = useRef(map.positions);
  spots.current = map.positions;
  useEffect(() => {
    const element = frame.current;
    const focused = ({ target }: FocusEvent) => {
      if (!(target instanceof Element) || !target.matches(':focus-visible')) return;
      const name = target.closest<HTMLElement>('[data-spot]')?.dataset.spot;
      const spot = spots.current.find((one) => one.name === name);
      if (spot) goTo.current(showing(now.current, spot.shape));
    };
    element?.addEventListener('focusin', focused);
    return () => element?.removeEventListener('focusin', focused);
  }, []);

  // React's own listeners can't keep the page from scrolling.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let elsewhere = 0;
    let zoomedAt = 0;
    const wheel = (event: WheelEvent) => {
      const { zoom } = now.current;
      // The page was already scrolling when the map came under the pointer.
      if (!event.ctrlKey && event.timeStamp - elsewhere < quick) return;
      const turned = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
      if (zoom === 1 && turned >= 0 && !event.ctrlKey) {
        // All of the map is seen: the page scrolls on, but not with the turn that got here.
        if (event.timeStamp - zoomedAt < quick) event.preventDefault();
        return;
      }
      event.preventDefault();
      zoomedAt = event.timeStamp;
      const { left, top, width, height } = element.getBoundingClientRect();
      const grown = Math.exp(-Math.min(300, Math.max(-300, turned)) * (event.ctrlKey ? 0.01 : 0.002));
      goTo.current(
        zoomed(now.current, zoom * grown, {
          x: (event.clientX - left) / width,
          y: (event.clientY - top) / height,
        }),
        Math.abs(turned) >= 50,
      );
    };
    const anywhere = (event: WheelEvent) => {
      if (!event.defaultPrevented) elsewhere = event.timeStamp;
    };
    const touch = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    };
    element.addEventListener('wheel', wheel, { passive: false });
    element.addEventListener('touchmove', touch, { passive: false });
    window.addEventListener('wheel', anywhere, { passive: true });
    return () => {
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('touchmove', touch);
      window.removeEventListener('wheel', anywhere);
    };
  }, []);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  /** What the fingers or the mouse are doing since they went down. */
  const hold = useRef<{
    x: number;
    y: number;
    apart: number;
    view: View;
    from: ShapePoint;
    moved: boolean;
    button: boolean;
  }>(undefined);
  /** Two fingers were on it, so nothing is drawn when they leave. */
  const pinched = useRef(false);
  const last = useRef<{ time: number; x: number; y: number; view: View; point: ShapePoint }>(undefined);
  const content = useRef<HTMLDivElement>(null);
  /** The point of the map there. */
  const at = ({ clientX, clientY }: PointerEvent) => {
    const box = content.current?.getBoundingClientRect() ?? new DOMRect();
    const part = (value: number) => Math.min(1, Math.max(0, value));
    return { x: part((clientX - box.left) / box.width), y: part((clientY - box.top) / box.height) };
  };
  /** The middle of all fingers and how far apart the first two are. */
  const fingers = () => {
    const all = [...pointers.current.values()];
    const [one, other] = all;
    return {
      x: all.reduce((sum, { x }) => sum + x, 0) / all.length,
      y: all.reduce((sum, { y }) => sum + y, 0) / all.length,
      apart: one && other ? Math.hypot(one.x - other.x, one.y - other.y) : 0,
    };
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const second = pointers.current.size > 1;
    if (second) pinched.current = true;
    hold.current = {
      ...fingers(),
      view: now.current,
      from: at(event),
      moved: second,
      button: event.target instanceof Element && !!event.target.closest('button'),
    };
    if (onDraw || second) event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const start = hold.current;
    if (!start || !pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { x, y, apart } = fingers();
    const [across, down] = [x - start.x, y - start.y];
    if (Math.abs(across) + Math.abs(down) > 5) {
      // Captured only now, because a button must still get a press that doesn't move.
      if (!start.moved && !onDraw) event.currentTarget.setPointerCapture(event.pointerId);
      start.moved = true;
    }
    const box = event.currentTarget.getBoundingClientRect();
    if (start.apart > 0 && apart > 0) {
      const middle = { x: (start.x - box.left) / box.width, y: (start.y - box.top) / box.height };
      go(
        dragged(
          zoomed(start.view, (start.view.zoom * apart) / start.apart, middle),
          across / box.width,
          down / box.height,
        ),
        false,
      );
    } else if (start.moved && !onDraw && start.view.zoom > 1)
      go(dragged(start.view, across / box.width, down / box.height), false);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const start = hold.current;
    if (!pointers.current.delete(event.pointerId) || !start) return;
    if (pointers.current.size > 0) {
      // The finger that stays drags on from where it is.
      hold.current = { ...start, ...fingers(), view: now.current, moved: true };
      return;
    }
    hold.current = undefined;
    if (onDraw) {
      if (!pinched.current) onDraw(start.from, at(event));
      pinched.current = false;
      return;
    }
    if (start.moved || start.button) return;
    const point = at(event);
    const before = last.current;
    if (
      before &&
      event.timeStamp - before.time < quick &&
      Math.hypot(event.clientX - before.x, event.clientY - before.y) < 24
    ) {
      last.current = undefined;
      go({ zoom: Math.max(2, before.view.zoom * 2), ...before.point });
      return;
    }
    last.current = { time: event.timeStamp, x: event.clientX, y: event.clientY, view: now.current, point };
    onPress?.(point);
  };
  const { left, top } = placed(view);
  const names =
    width > 0 && ratio
      ? placeNames<Named & { node?: ReactNode }>(
          held,
          named,
          { width: width * roughly(view.zoom), height: (width * roughly(view.zoom)) / ratio },
          sizes,
          chosen,
        )
      : [];
  const seen = zones.filter((zone) => map.positions.some((spot) => spot.zone === zone && spot.shape.length > 0));
  return (
    // All of a tall map fits on the screen.
    <div className="mx-auto" style={{ maxWidth: `min(48rem, max(20rem, calc(80dvh * ${ratio ?? 1})))` }}>
      <div className="mb-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {above ?? (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-small text-text-muted">
              {seen.map((zone) => (
                <li key={zone} className="flex items-center gap-1.5">
                  <ZoneDot zone={zone} />
                  {t(zoneLooks[zone][0])}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex gap-1">
          <IconButton
            label={t('Ph_ZoomOut')}
            disabled={view.zoom === 1}
            onClick={() => go(zoomed(view, view.zoom / 1.6))}
          >
            <Icon name="minus" />
          </IconButton>
          <IconButton
            label={t('Ph_ZoomIn')}
            disabled={view.zoom >= most}
            onClick={() => go(zoomed(view, view.zoom * 1.6))}
          >
            <Icon name="plus" />
          </IconButton>
          <IconButton label={t('Ln_WholeMap')} disabled={view.zoom === 1} onClick={() => go(whole)}>
            <Icon name="whole" />
          </IconButton>
        </div>
      </div>
      <div className="relative">
        <div
          ref={frame}
          style={{ aspectRatio: ratio ?? 1 }}
          className={cn(
            'relative overflow-clip rounded-card border border-border-strong bg-[#15171b] select-none',
            // Drawing and dragging on a phone must not scroll the page.
            onDraw || view.zoom > 1 ? 'touch-none' : 'touch-pan-y',
            onDraw
              ? 'cursor-crosshair'
              : view.zoom > 1
                ? 'cursor-grab active:cursor-grabbing'
                : onPress && 'cursor-pointer',
          )}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={(event) => {
            pointers.current.delete(event.pointerId);
            hold.current = undefined;
            if (pointers.current.size === 0) pinched.current = false;
          }}
        >
          <div
            ref={content}
            style={{ left: `${left * 100}%`, top: `${top * 100}%`, width: `${view.zoom * 100}%` }}
            className={cn('absolute', smooth && 'duration-300 ease-out motion-safe:transition-[left,top,width]')}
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
                className={cn(
                  'absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap',
                  node
                    ? 'z-1'
                    : 'pointer-events-none rounded-[3px] bg-black/65 px-1 text-[0.6875rem]/4 font-medium text-white',
                  !node && name === chosen && 'z-1 bg-black text-small ring-1 ring-white',
                  faded && 'opacity-50',
                )}
              >
                {node ?? label}
              </span>
            ))}
            {over}
          </div>
        </div>
        {view.zoom > 1.3 && map.imageUrl && (
          <span
            aria-hidden="true"
            style={{ aspectRatio: ratio ?? 1 }}
            className="throw-in pointer-events-none absolute top-2 left-2 w-18 overflow-hidden rounded-[4px] border border-white/40 bg-black/80 sm:w-24"
          >
            <img src={map.imageUrl} alt="" className="size-full brightness-150" />
            <span
              style={{
                left: `${(view.x - 0.5 / view.zoom) * 100}%`,
                top: `${(view.y - 0.5 / view.zoom) * 100}%`,
                width: `${100 / view.zoom}%`,
                height: `${100 / view.zoom}%`,
              }}
              className="absolute border-[1.5px] border-white bg-white/15"
            />
          </span>
        )}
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
