import type { PointerEvent, ReactNode } from 'react';
import type { LineupMap, ShapePoint } from '@/api/generated';
import { cn } from '@/lib/cn';
import { middle, polygon } from './shapes';

/** The map's picture with things drawn over it; points are parts of its width and height. */
export function MapBoard({
  map,
  children,
  over,
  className,
  onDown,
  onMove,
  onUp,
}: {
  map: LineupMap;
  /** Shapes, in a box of 100 by 100. */
  children?: ReactNode;
  /** Buttons and names, placed in percent. */
  over?: ReactNode;
  className?: string;
  onDown?: (point: ShapePoint, event: PointerEvent) => void;
  onMove?: (point: ShapePoint) => void;
  onUp?: (point: ShapePoint) => void;
}) {
  const at = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    const part = (value: number) => Math.min(1, Math.max(0, value));
    return { x: part((event.clientX - box.left) / box.width), y: part((event.clientY - box.top) / box.height) };
  };
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-card border border-border-strong bg-sunken select-none',
        className,
      )}
      onPointerDown={onDown && ((event) => event.button === 0 && onDown(at(event), event))}
      onPointerMove={onMove && ((event) => onMove(at(event)))}
      onPointerUp={onUp && ((event) => onUp(at(event)))}
    >
      <img src={map.imageUrl ?? ''} alt={map.name} draggable={false} className="block w-full" />
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full"
      >
        {children}
      </svg>
      {over}
    </div>
  );
}

const looks = {
  plain: 'fill-white/8 stroke-white/50',
  spot: 'fill-c-sky/20 stroke-c-sky',
  chosen: 'fill-c-amber/35 stroke-c-amber',
  from: 'fill-c-mint/30 stroke-c-mint',
};

/** The colors stay the same in every theme, because the pictures do. */
export const MapShape = ({ points, look }: { points: ShapePoint[]; look: keyof typeof looks }) => (
  <polygon
    points={polygon(points)}
    vectorEffect="non-scaling-stroke"
    className={cn('stroke-2 transition-colors duration-180', looks[look])}
  />
);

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

/** A name on the map, in the middle of its shape. */
export const placed = (points: ShapePoint[]) => {
  const { x, y } = middle(points);
  return { left: `${x * 100}%`, top: `${y * 100}%` };
};
