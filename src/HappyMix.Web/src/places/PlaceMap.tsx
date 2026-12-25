import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { PlaceKind } from '@/api/generated';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import {
  type Box,
  dragged,
  labelRoom,
  labelWidth,
  type MapView,
  marksOf,
  namedMarks,
  onMap,
  type Point,
  pointAt,
  tilesOf,
  viewOf,
  zoomed,
} from './map';
import { digitsOf, kindText } from './rules';

interface MapPlace extends Point {
  id: string;
  name: string;
  kind: PlaceKind;
  stars: number | null;
}

/** A press that moves less than this is a press on a spot, not a drag. */
const still = 6;

/** OpenStreetMap with places on it: dragging, the wheel, two fingers and the keyboard move it. */
export function PlaceMap({
  label,
  places,
  shown,
  look,
  picked,
  onPick,
  onOpen,
  className,
}: {
  label: string;
  places: MapPlace[];
  /** The one that is open. */
  shown?: string;
  /** Moves the map there each time it changes; without it the map shows all places. */
  look?: Point;
  picked?: Point;
  onPick?: (point: Point) => void;
  onOpen?: (id: string) => void;
  className?: string;
}) {
  const t = useText();
  const { format } = useServer();
  const frame = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box>({ width: 0, height: 0 });
  const [moved, setMoved] = useState<MapView>();
  const view = moved ?? viewOf(look ? [look] : places, box);
  const now = useRef({ view, box });
  now.current = { view, box };
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<{ x: number; y: number }>(undefined);

  const change = (next: MapView) => {
    now.current.view = next;
    setMoved(next);
  };
  const { latitude, longitude } = look ?? {};
  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return;
    setMoved((old) => (old ? { latitude, longitude, zoom: Math.max(old.zoom, 14) } : undefined));
  }, [latitude, longitude]);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const watch = new ResizeObserver(() => setBox({ width: element.clientWidth, height: element.clientHeight }));
    watch.observe(element);
    // React's own wheel events can't stop the page from scrolling.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { left, top } = element.getBoundingClientRect();
      const { view: from, box: size } = now.current;
      const by = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
      const next = zoomed(from, from.zoom - Math.max(-1, Math.min(1, by / 240)), size, {
        x: event.clientX - left,
        y: event.clientY - top,
      });
      now.current.view = next;
      setMoved(next);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      watch.disconnect();
      element.removeEventListener('wheel', wheel);
    };
  }, []);

  const spot = (event: PointerEvent) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, spot(event));
    press.current = fingers.current.size === 1 ? spot(event) : undefined;
  };
  const move = (event: PointerEvent) => {
    const from = fingers.current.get(event.pointerId);
    if (!from) return;
    const to = spot(event);
    if (press.current && Math.hypot(to.x - press.current.x, to.y - press.current.y) < still) return;
    press.current = undefined;
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, to);
    const { view: old } = now.current;
    if (!other) {
      change(dragged(old, to.x - from.x, to.y - from.y));
      return;
    }
    // Two fingers: the map follows their middle and grows with the distance between them.
    const apart = (at: { x: number; y: number }) => Math.max(1, Math.hypot(at.x - other.x, at.y - other.y));
    const middle = { x: (to.x + other.x) / 2, y: (to.y + other.y) / 2 };
    const along = dragged(old, (to.x - from.x) / 2, (to.y - from.y) / 2);
    change(zoomed(along, along.zoom + Math.log2(apart(to) / apart(from)), box, middle));
  };
  const up = (event: PointerEvent) => {
    fingers.current.delete(event.pointerId);
    const at = press.current;
    press.current = undefined;
    if (at && event.type === 'pointerup') onPick?.(pointAt(at.x, at.y, now.current.view, box));
  };
  const step = 80;
  const keys: Record<string, () => MapView> = {
    ArrowLeft: () => dragged(view, step, 0),
    ArrowRight: () => dragged(view, -step, 0),
    ArrowUp: () => dragged(view, 0, step),
    ArrowDown: () => dragged(view, 0, -step),
    '+': () => zoomed(view, view.zoom + 1, box),
    '=': () => zoomed(view, view.zoom + 1, box),
    '-': () => zoomed(view, view.zoom - 1, box),
  };
  const marks = box.width > 0 ? marksOf(places, view, box) : [];
  const named = namedMarks(marks, ({ name, kind }) => labelWidth(name, t(kindText(kind))), shown);
  const mark = picked && onMap(picked, view, box);
  const pin =
    'absolute z-10 inline-flex min-h-8 -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full border-2 px-2.5 text-small font-semibold whitespace-nowrap shadow-float hover:z-20 focus-visible:z-20';
  return (
    <section
      aria-label={label}
      className={cn('relative overflow-hidden rounded-card border border-border bg-surface-2', className)}
    >
      <div
        ref={frame}
        role="application"
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the map.
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(event) => {
          const next = keys[event.key];
          if (!next) return;
          event.preventDefault();
          change(next());
        }}
        className={cn(
          'absolute inset-0 touch-none select-none focus-visible:-outline-offset-2',
          onPick ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing',
        )}
      >
        {box.width > 0 &&
          tilesOf(view, box).map((one) => (
            <img
              key={one.key}
              src={one.url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none"
              style={{ left: one.left, top: one.top, width: one.size + 0.5, height: one.size + 0.5 }}
            />
          ))}
      </div>
      {marks.map(({ x, y, places: here }) => {
        const [first] = here;
        if (!first) return null;
        const open = here.some(({ id }) => id === shown);
        const single = here.length === 1;
        const about = `${first.name}, ${t(kindText(first.kind))}`;
        return (
          <button
            key={here.map(({ id }) => id).join()}
            type="button"
            disabled={!onOpen}
            title={single ? about : here.map(({ name }) => name).join(', ')}
            aria-label={single ? about : t('Places_Several', here.length)}
            onClick={() => {
              // Several at the very same spot never come apart, so the first one opens.
              if (single || view.zoom >= 17.5) onOpen?.(first.id);
              else change(viewOf(here, box, 18));
            }}
            style={{ left: x, top: y }}
            className={cn(
              pin,
              open ? 'border-white bg-text text-bg' : 'border-white bg-brand text-brand-ink',
              !single && 'min-w-9 justify-center',
            )}
          >
            {single
              ? first.stars === null
                ? '★'
                : `★ ${format.number(first.stars, digitsOf(first.stars))}`
              : here.length}
            {single && named.has(first.id) && (
              <span
                style={{ maxWidth: labelRoom.most }}
                className="absolute top-full left-1/2 mt-1 w-max -translate-x-1/2 rounded-sm bg-surface/90 px-1.5 py-0.5 text-center leading-tight text-text shadow-float"
              >
                <span className="block truncate text-caption font-semibold">{first.name}</span>
                <span className="block truncate text-[0.6875rem] font-normal text-text-muted">
                  {t(kindText(first.kind))}
                </span>
              </span>
            )}
          </button>
        );
      })}
      {mark && (
        <span
          className="pointer-events-none absolute z-20 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-danger shadow-float"
          style={{ left: mark.x, top: mark.y }}
          data-picked
        />
      )}
      <div className="absolute top-2 right-2 z-30 flex flex-col gap-1.5">
        <MapButton icon="plus" label={t('Places_ZoomIn')} onClick={() => change(zoomed(view, view.zoom + 1, box))} />
        <MapButton label={t('Places_ZoomOut')} onClick={() => change(zoomed(view, view.zoom - 1, box))} />
        {places.length > 0 && (
          <MapButton icon="map" label={t('Places_ShowAll')} onClick={() => change(viewOf(places, box))} />
        )}
      </div>
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className="absolute right-0 bottom-0 z-30 bg-surface/90 px-1.5 py-0.5 text-caption text-text-muted hover:text-text"
      >
        © OpenStreetMap contributors
      </a>
    </section>
  );
}

const MapButton = ({ icon, label, onClick }: { icon?: IconName; label: string; onClick: () => void }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={onClick}
    className="icon-host grid size-9.5 place-items-center rounded-control border border-border-strong bg-surface shadow-float hover:bg-surface-2 max-md:size-11"
  >
    {icon ? <Icon name={icon} /> : <span aria-hidden="true" className="h-0.5 w-3.5 bg-current" />}
  </button>
);
