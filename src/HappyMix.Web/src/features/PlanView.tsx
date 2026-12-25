import { type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MapLayout, PlanFloor } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { type Shape, shapes } from '@/components/icons';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { draw, fontSize, type MarkKind, markKinds, marksOf, place } from './plan';

/** The least and the most pixels a cell of the plan has before it is zoomed. */
const least = 11;
const most = 44;
const steps = [1, 1.5, 2.25, 3.4];

const markColors: Record<MarkKind, string> = {
  fuse: 'text-c-amber',
  exit: 'text-c-mint',
  hiding: 'text-c-sky',
  cursed: 'text-c-violet',
};

/** One floor to press rooms on, to zoom and to drag. Names show where they fit. */
export function PlanView({
  floor,
  layout,
  label,
  shown,
  shade,
  chosen,
  choose,
  children,
}: {
  floor: PlanFloor;
  layout: MapLayout;
  label: string;
  shown: MarkKind[];
  /** Darkens the rooms the ghost never picks. */
  shade: boolean;
  chosen: string | undefined;
  choose: (room: string | undefined) => void;
  /** Stands beside the zoom: the choice of a floor. */
  children?: ReactNode;
}) {
  const t = useText();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [step, setStep] = useState(0);
  const grab = useRef<{ x: number; y: number; left: number; top: number; moved: boolean }>(undefined);
  const { view, rooms, stairs } = draw(floor, layout.open);
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => setWidth(element.clientWidth));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const fit = Math.min((width - 2) / view.width, 520 / view.height, most);
  const unit = Math.max(fit, least) * (steps[step] ?? 1);
  // The middle of what is seen stays in the middle.
  const before = useRef(0);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || width === 0) return;
    if (before.current === 0) element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
    else if (before.current !== unit) {
      const grown = unit / before.current;
      element.scrollLeft = (element.scrollLeft + element.clientWidth / 2) * grown - element.clientWidth / 2;
      element.scrollTop = (element.scrollTop + element.clientHeight / 2) * grown - element.clientHeight / 2;
    }
    before.current = unit;
  }, [unit, width]);
  const inside = rooms.find(({ name }) => name === chosen)?.inside;
  const middleX = inside && (inside.x - view.x + inside.width / 2) * unit;
  const middleY = inside && (inside.y - view.y + inside.height / 2) * unit;
  // A room chosen in a list may be outside of what is seen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: zooming keeps the place by itself.
  useEffect(() => {
    const element = frame.current;
    if (!element || middleX === undefined || middleY === undefined) return;
    const seen =
      middleX > element.scrollLeft + 20 &&
      middleX < element.scrollLeft + element.clientWidth - 20 &&
      middleY > element.scrollTop + 20 &&
      middleY < element.scrollTop + element.clientHeight - 20;
    if (!seen) element.scrollTo({ left: middleX - element.clientWidth / 2, top: middleY - element.clientHeight / 2 });
  }, [chosen, floor]);

  // Fingers scroll by themselves; a mouse drags.
  const down = (event: PointerEvent) => {
    const element = frame.current;
    if (event.pointerType !== 'mouse' || event.button !== 0 || !element) return;
    grab.current = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
      moved: false,
    };
  };
  const move = (event: PointerEvent) => {
    const start = grab.current;
    const element = frame.current;
    if (!start || !element || event.buttons === 0) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (Math.abs(x) + Math.abs(y) > 5) start.moved = true;
    if (!start.moved) return;
    element.scrollLeft = start.left - x;
    element.scrollTop = start.top - y;
  };
  const press = (room: string) => {
    if (!grab.current?.moved) choose(room === chosen ? undefined : room);
  };
  const outline = rooms.find(({ name, open }) => open && name === chosen);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
        <div className="min-w-0 flex-1">{children}</div>
        <div className="flex gap-1.5">
          <IconButton label={t('Ph_ZoomOut')} disabled={step === 0} onClick={() => setStep(step - 1)}>
            <Icon name="minus" />
          </IconButton>
          <IconButton label={t('Ph_ZoomIn')} disabled={step === steps.length - 1} onClick={() => setStep(step + 1)}>
            <Icon name="plus" />
          </IconButton>
        </div>
      </div>
      <div
        ref={frame}
        data-testid="plan"
        onPointerDown={down}
        onPointerMove={move}
        className={cn(
          'no-scrollbar max-h-140 overflow-auto overscroll-x-contain rounded-control border border-border-strong bg-sunken',
          (unit > fit || step > 0) && 'cursor-grab active:cursor-grabbing',
        )}
      >
        {width > 0 && (
          <svg
            role="img"
            aria-label={label}
            width={view.width * unit}
            height={view.height * unit}
            viewBox={`${view.x * unit} ${view.y * unit} ${view.width * unit} ${view.height * unit}`}
            className="mx-auto block select-none"
          >
            <g transform={`scale(${unit})`}>
              {rooms.map((room) => (
                // biome-ignore lint/a11y/noStaticElementInteractions: the list of rooms under the plan does the same.
                <path
                  key={room.name}
                  d={room.path}
                  data-room={room.name}
                  vectorEffect="non-scaling-stroke"
                  onClick={room.open ? () => press(room.name) : undefined}
                  className={cn(
                    'fill-surface stroke-border-hover stroke-[1.5]',
                    room.open ? 'cursor-pointer hover:fill-hover' : 'opacity-25',
                    shade && layout.noGhost.includes(room.name) && 'fill-border-strong',
                    chosen === room.name && 'fill-surface-2',
                  )}
                >
                  <title>{room.name}</title>
                </path>
              ))}
              <path d={stairs} vectorEffect="non-scaling-stroke" className="fill-none stroke-border-hover" />
              {outline && (
                <path
                  d={outline.path}
                  vectorEffect="non-scaling-stroke"
                  className="pointer-events-none fill-none stroke-brand stroke-3"
                />
              )}
            </g>
            <g className="pointer-events-none">
              {rooms
                .filter(({ open }) => open)
                .map((room) => {
                  const { lines, marks } = place(room, marksOf(layout, room.name, shown), unit);
                  return (
                    <g key={room.name}>
                      {lines.map((line) => (
                        <text
                          key={line.y}
                          x={line.x}
                          y={line.y}
                          textAnchor="middle"
                          fontSize={fontSize}
                          className="fill-text font-medium"
                        >
                          {line.text}
                        </text>
                      ))}
                      {marks.map((mark) => (
                        <g
                          key={mark.kind}
                          data-mark={mark.kind}
                          transform={`translate(${mark.x} ${mark.y})`}
                          className={markColors[mark.kind]}
                        >
                          <rect
                            width={mark.width}
                            height={mark.size}
                            rx={3}
                            className="fill-bg stroke-current stroke-[1.25]"
                          />
                          <g
                            transform={`translate(${mark.size * 0.14} ${mark.size * 0.14}) scale(${(mark.size * 0.72) / 24})`}
                          >
                            {(shapes[markKinds[mark.kind].icon as keyof typeof shapes] as Shape[]).map((shape) => {
                              const path = typeof shape === 'string' ? shape : shape[0];
                              return (
                                <path key={path} d={path} className="fill-none stroke-current" strokeWidth={2.25} />
                              );
                            })}
                          </g>
                          {mark.count > 1 && (
                            <text
                              x={mark.size * 1.22}
                              y={mark.size * 0.72}
                              textAnchor="middle"
                              fontSize={mark.size * 0.62}
                              className="fill-current font-semibold"
                            >
                              {mark.count}
                            </text>
                          )}
                        </g>
                      ))}
                    </g>
                  );
                })}
            </g>
          </svg>
        )}
      </div>
    </div>
  );
}

export const markColor = (kind: MarkKind) => markColors[kind];
