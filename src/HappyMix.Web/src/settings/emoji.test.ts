import { expect, test } from 'vitest';
import { emojiGroups, findEmoji, pastedEmoji } from './emoji';

const own = [{ text: '<:fire_cat:123456789012345678>', name: 'fire_cat' }];

test('emoji are found by English, Ukrainian and Russian words, the server’s own first', () => {
  expect(findEmoji(own, 'fire')[0]?.text).toBe(own[0]?.text);
  expect(findEmoji([], 'fire').map((emoji) => emoji.text)).toContain('🔥');
  expect(findEmoji([], 'вогонь')[0]?.text).toBe('🔥');
  expect(findEmoji([], ':flag ua').map((emoji) => emoji.text)).toEqual(['🇺🇦']);
  expect(findEmoji([], 'nothing like this')).toEqual([]);
});

test('the server’s kind shows only when it has emoji', () => {
  expect(Object.keys(emojiGroups([])).slice(0, 2)).toEqual(['popular', 'faces']);
  expect(Object.keys(emojiGroups(own)).slice(0, 2)).toEqual(['popular', 'server']);
  expect(emojiGroups([]).popular?.length).toBeGreaterThan(35);
});

test('a pasted emoji is taken as it is', () => {
  expect(pastedEmoji(' 👍🏽 ')).toBe('👍🏽');
  expect(pastedEmoji('🇺🇦')).toBe('🇺🇦');
  expect(pastedEmoji('<a:party:123456789012345678>')).toBe('<a:party:123456789012345678>');
  expect(pastedEmoji('🔥🔥')).toBeUndefined();
  expect(pastedEmoji('fire')).toBeUndefined();
  expect(pastedEmoji('7')).toBeUndefined();
});
