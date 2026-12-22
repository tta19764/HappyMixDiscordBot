import { expect, test } from 'vitest';
import type { ServerSetting } from '@/api/generated';
import { current, edited, example, isValid, matches } from './values';

const setting = (key: string, value: string, more: Partial<ServerSetting> = {}): ServerSetting => ({
  key,
  section: 'any',
  kind: 'number',
  value,
  default: '10',
  min: 0,
  max: 100,
  unit: null,
  choices: null,
  parent: null,
  ...more,
});

test('an edit goes away when the saved value is back', () => {
  const settings = [setting('coins.voice', '10')];
  const edits = edited(settings, {}, 'coins.voice', '20');
  expect(current(settings, edits)).toEqual({ 'coins.voice': '20' });
  expect(edited(settings, edits, 'coins.voice', '10')).toEqual({});
});

test('numbers stay whole and inside their range', () => {
  expect(['0', '100', '', '-1', '1.5', '101'].map((value) => isValid(setting('a.b', '1'), value))).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
});

test('hints work out what a number means', () => {
  expect(example('coins.voice', { 'coins.voice': '10' })).toBe('40');
  expect(example('coins.message', { 'coins.message': '2', 'coins.messagesPerDay': '30' })).toBe('60');
  expect(example('esports.lead', { 'esports.lead': '30' })).toBe('19:30');
  expect(example('esports.lead', { 'esports.lead': '1440' })).toBe('20:00');
  expect(example('coins.enabled', {})).toBeUndefined();
});

test('search finds every word in any order', () => {
  expect(matches('Coins for an hour in voice', 'voice coin')).toBe(true);
  expect(matches('Coins for an hour in voice', 'voice sound')).toBe(false);
});
