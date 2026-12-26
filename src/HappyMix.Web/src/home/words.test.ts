import { expect, test } from 'vitest';
import type { HomeWeekBoard } from '@/api/generated';
import { roleName } from '@/groups/statNames';
import { createFormat } from '@/lib/format';
import type { T } from '@/lib/useText';
import { boardScore } from './words';

const text = (language: string) => Object.assign((key: string) => key, { language }) as unknown as T;

test('a week’s time has one digit below ten hours and none above', () => {
  const format = createFormat(text('en'), 'Europe/Kyiv');
  const voice = { kind: 'voice' } as HomeWeekBoard;
  expect(boardScore(format, voice, 41_461)).toBe('12');
  expect(boardScore(format, voice, 9_000)).toBe('2.5');
});

test('Ukrainian days have an apostrophe that the site’s font knows', () => {
  const format = createFormat(text('uk'), 'Europe/Kyiv');
  expect(format.weekday('friday')).toBe('П’ятниця');
  expect(format.fullDay(new Date('2026-12-25T12:00:00Z'))).toContain('П’ятниця');
});

test('roles of games have names in the reader’s language', () => {
  expect(roleName(text('uk'), 'UTILITY')).toBe('Lane_utility');
  expect(roleName(text('uk'), 'safe')).toBe('Lane_safe');
  expect(roleName(text('uk'), '4')).toBe('Meta_Pos_4');
  expect(roleName(text('uk'), 'new_role')).toBe('New role');
});
