/** Where a map looks: its middle and how near it is. */
export interface MapView {
  latitude: number;
  longitude: number;
  /** 0 shows the whole world in one tile; each step makes everything twice as large. */
  zoom: number;
}
export interface Point {
  latitude: number;
  longitude: number;
}
export interface Box {
  width: number;
  height: number;
}

const tile = 256;
export const leastZoom = 2;
export const mostZoom = 18;
const edge = 85.05;

/** What a map without places shows: Ukraine. */
export const startView: MapView = { latitude: 48.6, longitude: 31.2, zoom: 5 };

const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most);
const wrap = (longitude: number) => ((((longitude + 180) % 360) + 360) % 360) - 180;

/** Pixels from the world's top left corner, in the projection OpenStreetMap's tiles have. */
function project({ latitude, longitude }: Point, zoom: number) {
  const size = tile * 2 ** zoom;
  const sine = Math.sin((clamp(latitude, -edge, edge) * Math.PI) / 180);
  return {
    x: ((longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size,
  };
}

function unproject(x: number, y: number, zoom: number): Point {
  const size = tile * 2 ** zoom;
  const latitude = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;
  return { latitude: clamp(latitude, -edge, edge), longitude: wrap((x / size) * 360 - 180) };
}

/** Where a point is on the shown map, in pixels from its top left corner. */
export function onMap(point: Point, view: MapView, box: Box) {
  const size = tile * 2 ** view.zoom;
  const middle = project(view, view.zoom);
  const { x, y } = project(point, view.zoom);
  // The world repeats sideways; the copy nearest to the middle is the one that shows.
  const across = x - middle.x - Math.round((x - middle.x) / size) * size;
  return { x: across + box.width / 2, y: y - middle.y + box.height / 2 };
}

/** The point under a pixel of the shown map. */
export function pointAt(x: number, y: number, view: MapView, box: Box): Point {
  const middle = project(view, view.zoom);
  return unproject(middle.x + x - box.width / 2, middle.y + y - box.height / 2, view.zoom);
}

/** The map after it was dragged. */
export const dragged = (view: MapView, dx: number, dy: number): MapView => ({
  ...pointAt(-dx, -dy, view, { width: 0, height: 0 }),
  zoom: view.zoom,
});

/** The map nearer or farther, while the point under one pixel stays there. */
export function zoomed(view: MapView, zoom: number, box: Box, at = { x: box.width / 2, y: box.height / 2 }): MapView {
  const next = clamp(zoom, leastZoom, mostZoom);
  const kept = project(pointAt(at.x, at.y, view, box), next);
  return { ...unproject(kept.x - at.x + box.width / 2, kept.y - at.y + box.height / 2, next), zoom: next };
}

/** The pictures that cover the shown map, with where each belongs. */
export function tilesOf(view: MapView, box: Box) {
  const level = Math.round(view.zoom);
  const count = 2 ** level;
  const size = tile * 2 ** (view.zoom - level);
  const middle = project(view, view.zoom);
  const left = middle.x - box.width / 2;
  const top = middle.y - box.height / 2;
  const tiles: { key: string; url: string; left: number; top: number; size: number }[] = [];
  for (let y = Math.max(0, Math.floor(top / size)); y < Math.min(count, Math.ceil((top + box.height) / size)); y++)
    for (let x = Math.floor(left / size); x < Math.ceil((left + box.width) / size); x++) {
      const column = ((x % count) + count) % count;
      tiles.push({
        key: `${level}/${x}/${y}`,
        url: `https://tile.openstreetmap.org/${level}/${column}/${y}.png`,
        left: x * size - left,
        top: y * size - top,
        size,
      });
    }
  return tiles;
}

/** The nearest map that shows all the points. */
export function viewOf(points: Point[], box: Box, nearest = 15): MapView {
  const [first] = points;
  if (!first || box.width === 0 || box.height === 0) return startView;
  const at = points.map((point) => project(point, 0));
  const [left, right] = [Math.min(...at.map(({ x }) => x)), Math.max(...at.map(({ x }) => x))];
  const [top, bottom] = [Math.min(...at.map(({ y }) => y)), Math.max(...at.map(({ y }) => y))];
  const room = (side: number, span: number) => Math.log2(Math.max(side - 96, 48) / Math.max(span, 1e-9));
  const zoom = clamp(Math.min(room(box.width, right - left), room(box.height, bottom - top)), leastZoom, nearest);
  return { ...unproject((left + right) / 2, (top + bottom) / 2, 0), zoom };
}

/** Places whose marks would cover each other share one, at the middle of them. */
export function marksOf<P extends Point>(places: P[], view: MapView, box: Box, apart = 44) {
  const marks: { x: number; y: number; places: P[] }[] = [];
  for (const place of places) {
    const { x, y } = onMap(place, view, box);
    const near = marks.find((mark) => Math.abs(mark.x - x) < apart && Math.abs(mark.y - y) < apart * 0.75);
    if (!near) marks.push({ x, y, places: [place] });
    else {
      const count = near.places.push(place);
      near.x += (x - near.x) / count;
      near.y += (y - near.y) / count;
    }
  }
  return marks.filter(({ x, y }) => x > -apart && y > -apart && x < box.width + apart && y < box.height + apart);
}

/** How much room a name on the map gets, in pixels. */
export const labelRoom = { most: 150, height: 38 };
export const labelWidth = (...lines: string[]) =>
  Math.min(labelRoom.most, 16 + 7.5 * Math.max(...lines.map((line) => line.length)));

/** The marks with room under them for a name: it covers no other mark and no other name. The open one is first in turn. */
export function namedMarks<P extends Point & { id: string }>(
  marks: { x: number; y: number; places: P[] }[],
  width: (place: P) => number,
  open?: string,
) {
  type Area = { left: number; right: number; top: number; bottom: number };
  const pins = marks.map(({ x, y }): Area => ({ left: x - 30, right: x + 30, top: y - 34, bottom: y }));
  const names: Area[] = [];
  const named = new Set<string>();
  const apart = (a: Area, b: Area) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  const turns = marks
    .flatMap(({ x, y, places: [place, ...more] }) => (place && more.length === 0 ? [{ x, y, place }] : []))
    .sort((a, b) => Number(b.place.id === open) - Number(a.place.id === open));
  for (const { x, y, place } of turns) {
    const half = width(place) / 2;
    const area = { left: x - half, right: x + half, top: y + 1, bottom: y + labelRoom.height };
    if (![...pins, ...names].every((other) => apart(area, other))) continue;
    names.push(area);
    named.add(place.id);
  }
  return named;
}

/** Metres between two points. */
export function metres(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const half = (from: number, to: number) => Math.sin(((to - from) * rad) / 2) ** 2;
  const part =
    half(a.latitude, b.latitude) +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * half(a.longitude, b.longitude);
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(part)));
}

/** Google Maps looks for these words; free, and without a key. Null for a link or a point, which is read here. */
export const googleSearch = (text: string) =>
  text.trim().length < 2 || /^\s*https?:/i.test(text) || !/\p{L}/u.test(text)
    ? null
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text.trim().slice(0, 200))}`;

/** The place itself by the link it was added with; otherwise only its point. */
export const googleMaps = ({ latitude, longitude, link }: Point & { link?: string | null }) =>
  link ?? `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(6)}%2C${longitude.toFixed(6)}`;
