/** Where a row lands after it was dragged by `dy`: it passes a neighbor once it covers half of it. */
export function landing(heights: readonly number[], from: number, dy: number) {
  const step = Math.sign(dy);
  let left = Math.abs(dy);
  let at = from;
  for (let next = from + step; step !== 0 && heights[next] !== undefined; next += step) {
    const height = heights[next] ?? 0;
    if (left < height / 2) break;
    left -= height;
    at = next;
  }
  return at;
}

/** How far the other rows step aside while a row from `from` would land at `to`. */
export const aside = (index: number, from: number, to: number, height: number) =>
  index > from && index <= to ? -height : index < from && index >= to ? height : 0;
