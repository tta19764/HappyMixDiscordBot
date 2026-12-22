import type { HourKind, HourSpan, PlanBoardRow } from '@/api/generated';

export const dayEnd = 1440;
export type Brush = Exclude<HourKind, 'voice'>;

/** Sorted, with neighbours of the same kind joined. */
export function tidy(spans: HourSpan[]): HourSpan[] {
  const result: HourSpan[] = [];
  for (const span of spans.filter((item) => item.from < item.to).toSorted((a, b) => a.from - b.from)) {
    const last = result.at(-1);
    if (last && last.kind === span.kind && last.to >= span.from)
      result[result.length - 1] = { ...last, to: Math.max(last.to, span.to) };
    else result.push(span);
  }
  return result;
}

/** The day with one stretch repainted, or cleared when there is no kind. */
export function paint(spans: HourSpan[], from: number, to: number, kind: Brush | null): HourSpan[] {
  const rest = spans.flatMap((span) => [
    { ...span, to: Math.min(span.to, from) },
    { ...span, from: Math.max(span.from, to) },
  ]);
  return tidy(kind ? [...rest, { from, to, kind }] : rest);
}

export const same = (a: HourSpan[], b: HourSpan[]) =>
  a.length === b.length &&
  a.every((span, index) => {
    const other = b[index];
    return span.from === other?.from && span.to === other.to && span.kind === other.kind;
  });

const isFree = (span: HourSpan) => span.kind === 'free' || span.kind === 'maybe';

/** Free or maybe free the whole time. A guess from voice doesn't count. */
export function isFreeAll(row: PlanBoardRow, from: number, to: number) {
  let at = from;
  for (const span of row.spans.filter(isFree)) if (span.from <= at && span.to > at) at = span.to;
  return at >= to;
}

/** How many people are free in each hour of the day. */
export const freeByHour = (rows: PlanBoardRow[]) =>
  Array.from({ length: 24 }, (_, hour) => rows.filter((row) => isFreeAll(row, hour * 60, hour * 60 + 60)).length);

/** 09:30 as minutes; 24:00 and, for the end of a stretch, 00:00 are the end of the day. */
export function toMinutes(time: string, end = false) {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const value = hours * 60 + minutes;
  return end && value === 0 ? dayEnd : value;
}
/** For a time field, which has no 24:00. */
export const toTime = (minutes: number) =>
  `${String(Math.floor((minutes % dayEnd) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
