import { expect, test } from 'vitest';
import { moves } from './BackgroundPicker';
import { movingWebp } from './webp';

const still = (...data: number[]) =>
  new Uint8Array([
    ...new TextEncoder().encode('RIFF'),
    ...[0, 0, 0, 0],
    ...new TextEncoder().encode('WEBPVP8 '),
    ...[data.length, 0, 0, 0],
    ...data,
    ...(data.length % 2 ? [0] : []),
  ]);

test('still pictures become one that moves', async () => {
  const file = movingWebp([still(1, 2, 3), still(4, 5)], 300, 200, 66);
  const view = new DataView(file.buffer);
  const name = (at: number) => String.fromCharCode(...file.subarray(at, at + 4));
  expect([name(0), view.getUint32(4, true), name(8), name(12)]).toEqual(['RIFF', file.length - 8, 'WEBP', 'VP8X']);
  // The size is kept one less than it is.
  expect([view.getUint16(24, true), view.getUint16(27, true)]).toEqual([299, 199]);
  const frames: number[][] = [];
  for (let at = 12; at < file.length; at += 8 + view.getUint32(at + 4, true) + (view.getUint32(at + 4, true) % 2))
    if (name(at) === 'ANMF') frames.push([view.getUint16(at + 20, true), ...file.subarray(at + 32, at + 35)]);
  expect(frames).toEqual([
    [66, 1, 2, 3],
    [66, 4, 5],
  ]);
  expect(await moves(new Blob([file]))).toBe(true);
});
