import type { ServerEmoji } from '@/api/generated';
import data from './emoji.json';

/** An emoji and the words it is found by; the first name is the one shown. */
export type EmojiChoice = { text: string; name: string; words: string };

const parse = (line: string): EmojiChoice => {
  const [text = '', words = ''] = line.split('|');
  return { text, name: words, words };
};
const groups: Record<string, EmojiChoice[]> = Object.fromEntries(
  Object.entries(data.groups).map(([group, lines]) => [group, lines.map(parse)]),
);
const all = Object.values(groups).flat();
const byText = new Map(all.map((emoji) => [emoji.text, emoji]));

/** Everything to choose from, by kind; the server's own come second and only when it has any. */
export function emojiGroups(own: ServerEmoji[]): Record<string, EmojiChoice[]> {
  return {
    popular: data.popular.flatMap((text) => byText.get(text) ?? []),
    ...(own.length > 0 && {
      server: own.map(({ text, name }) => ({ text, name, words: name.toLowerCase().replaceAll('_', ' ') })),
    }),
    ...groups,
  };
}

/** Emoji with a word starting with each typed word, the server's own first. */
export function findEmoji(own: ServerEmoji[], search: string, most = 120): EmojiChoice[] {
  const typed = search.toLowerCase().replace(/[:_]/g, ' ').split(/\s+/).filter(Boolean);
  return [...(emojiGroups(own).server ?? []), ...all]
    .filter(({ words }) => typed.every((word) => words.startsWith(word) || words.includes(` ${word}`)))
    .slice(0, most);
}

/** The text itself when it is one emoji someone pasted, a skin tone or another server's included. */
export function pastedEmoji(text: string): string | undefined {
  const emoji = text.trim();
  if (/^<a?:\w{2,32}:\d{15,21}>$/.test(emoji)) return emoji;
  // The phone's engine may not cut a text into what a person sees as letters.
  const single =
    'Segmenter' in Intl
      ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(emoji)].length === 1
      : Array.from(emoji).length <= 8 && !/[\s\w]{2}/.test(emoji);
  return single && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(emoji) ? emoji : undefined;
}
