import { expect, test } from 'vitest';
import type { HourSpan } from '@/api/generated';
import { freeByHour, isFreeAll, paint, toMinutes, toTime } from './spans';

const free = (from: number, to: number): HourSpan => ({ from, to, kind: 'free' });
const row = (...spans: HourSpan[]) => ({ userId: '1', spans, events: [] });

test('painting cuts what is under it and joins neighbours', () => {
  expect(paint([free(1080, 1380)], 1200, 1260, 'doNotDisturb')).toEqual([
    free(1080, 1200),
    { from: 1200, to: 1260, kind: 'doNotDisturb' },
    free(1260, 1380),
  ]);
  expect(paint([free(1080, 1200)], 1200, 1260, 'free')).toEqual([free(1080, 1260)]);
  expect(paint([free(1080, 1230)], 1200, 1260, null)).toEqual([free(1080, 1200)]);
  expect(paint([free(0, 1440)], 0, 1440, null)).toEqual([]);
});

test('someone is free when free and maybe hours cover the whole time', () => {
  const person = row(free(1080, 1200), { from: 1200, to: 1290, kind: 'maybe' });
  expect(isFreeAll(person, 1100, 1290)).toBe(true);
  expect(isFreeAll(person, 1100, 1300)).toBe(false);
  expect(isFreeAll(row({ from: 0, to: 1440, kind: 'voice' }), 600, 660)).toBe(false);
  expect(freeByHour([person]).flatMap((count, hour) => (count ? [hour] : []))).toEqual([18, 19, 20]);
});

test('times and minutes', () => {
  expect([toMinutes('09:30'), toMinutes('00:00'), toMinutes('00:00', true)]).toEqual([570, 0, 1440]);
  expect([toTime(570), toTime(1440)]).toEqual(['09:30', '00:00']);
});
