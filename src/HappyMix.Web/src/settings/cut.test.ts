import { expect, test } from 'vitest';
import { cutFields, firstPart, movePart, peaks } from './cut';

test('a long sound starts cut to the longest allowed', () => {
  expect(firstPart(30, 10)).toEqual({ start: 0, end: 10 });
  expect(firstPart(4, 10)).toEqual({ start: 0, end: 4 });
});

test('edges stay inside the sound and within the longest part', () => {
  const part = { start: 3, end: 8 };
  expect(movePart(part, 'end', 100, 30, 10)).toEqual({ start: 3, end: 13 });
  expect(movePart(part, 'start', -100, 30, 4)).toEqual({ start: 4, end: 8 });
  expect(movePart(part, 'start', 100, 30, 10).start).toBeCloseTo(7.8);
  expect(movePart(part, 'move', 100, 30, 10)).toEqual({ start: 25, end: 30 });
  expect(movePart(part, 'move', -100, 30, 10)).toEqual({ start: 0, end: 5 });
});

test('the whole sound is not cut', () => {
  expect(cutFields({ start: 0, end: 4 }, 4)).toEqual({ CutStart: 0, CutEnd: 0 });
  expect(cutFields({ start: 3, end: 8.25 }, 30)).toEqual({ CutStart: 3000, CutEnd: 8250 });
});

test('bars show the loudest point of their piece', () => {
  expect(peaks(new Float32Array([0, 0, 0, 0, -0.5, 0, 0, 0]), 2)).toEqual([0, 0.5]);
});
