/** The part of a sound to keep, in seconds. */
export interface Part {
  start: number;
  end: number;
}
export type Grip = 'start' | 'end' | 'move';

const shortest = 0.2;
const limit = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** The part a sound starts with: from its beginning, as long as is allowed. */
export const firstPart = (length: number, most: number): Part => ({ start: 0, end: Math.min(length, most) });

/** Moves an edge, or the whole part, by some seconds; it stays inside the sound and within the longest allowed. */
export function movePart({ start, end }: Part, grip: Grip, by: number, length: number, most: number): Part {
  if (grip === 'move') {
    const moved = limit(start + by, 0, length - (end - start));
    return { start: moved, end: moved + (end - start) };
  }
  return grip === 'start'
    ? { start: limit(start + by, Math.max(0, end - most), Math.max(0, end - shortest)), end }
    : { start, end: limit(end + by, Math.min(length, start + shortest), Math.min(length, start + most)) };
}

/** What the server is told, in milliseconds. The whole sound is 0 and 0. */
export function cutFields({ start, end }: Part, length: number) {
  const whole = start < 0.01 && end > length - 0.01;
  return whole ? { CutStart: 0, CutEnd: 0 } : { CutStart: Math.round(start * 1000), CutEnd: Math.round(end * 1000) };
}

/** The loudest point in each of `bars` equal pieces, from 0 to 1. */
export function peaks(data: Float32Array, bars: number): number[] {
  const step = data.length / bars;
  return Array.from({ length: bars }, (_, bar) => {
    let peak = 0;
    const last = Math.min(data.length, Math.ceil((bar + 1) * step));
    for (let i = Math.floor(bar * step); i < last; i += 4) peak = Math.max(peak, Math.abs(data[i] ?? 0));
    return Math.min(1, peak);
  });
}
