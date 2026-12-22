import { expect, test } from 'vitest';
import type { ServerSetting } from '@/api/generated';
import { beforeSave, current, edited, example, isValid, matches, twitchHandle } from './values';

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

test('lists are checked before they are sent', () => {
  const words = setting('cs2.streamTags', '', { kind: 'words', max: 3 });
  expect(isValid(words, 'one, two ,three')).toBe(true);
  expect(isValid(words, '1,2,3,4')).toBe(false);
  expect(isValid(words, 'x'.repeat(26))).toBe(false);
  expect(isValid({ ...words, unit: 'language' }, 'uk, en')).toBe(true);
  expect(isValid({ ...words, unit: 'language' }, 'uk1')).toBe(false);
  const names = setting('cs2.names', '', { kind: 'teamNames' });
  expect(['default', 'NAVI=3216\n\nVita = 3455', 'NAVI', 'NAVI=0'].map((value) => isValid(names, value))).toEqual([
    true,
    true,
    false,
    false,
  ]);
});

test('a Twitch channel is a name or a link', () => {
  expect(twitchHandle(' https://www.twitch.tv/ESL_CS/ ')).toBe('esl_cs');
  expect(twitchHandle('shroud')).toBe('shroud');
  expect(twitchHandle('https://example.com/shroud')).toBeUndefined();
});

test('another server for release news drops the channel, and undoing brings both back', () => {
  const settings = [setting('releases.server', '1'), setting('releases.channel', '10')];
  const edits = edited(settings, { 'releases.channel': '11' }, 'releases.server', '2');
  expect(edits).toEqual({ 'releases.server': '2' });
  expect(beforeSave(settings, edits)).toEqual({ 'releases.server': '1', 'releases.channel': '10' });
  expect(beforeSave(settings, { 'releases.channel': '11' })).toEqual({ 'releases.channel': '10' });
});
