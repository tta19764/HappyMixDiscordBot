import { expect, test } from 'vitest';
import en from './en.json';
import ru from './ru.json';
import uk from './uk.json';

const placeholders = (text: string) => [...new Set(text.match(/\{\{?\w+\}?\}/g))].sort();
// The plural endings differ between the languages: one/other in English, one/few/many in Ukrainian and Russian.
const plain = (texts: object) => Object.keys(texts).filter((key) => !/_(one|few|many|other|zero)$/.test(key)).sort();

test('every language has every text', () => {
  expect(plain(uk)).toEqual(plain(en));
  expect(plain(ru)).toEqual(plain(en));
});

test('Ukrainian words have the apostrophe that the font of the site has', () => {
  expect(Object.entries(uk).filter(([, text]) => /[\u02bc'`]/.test(text))).toEqual([]);
});

test('translations keep the values of the English text', () => {
  const english: Record<string, string> = en;
  for (const texts of [uk, ru] as Record<string, string>[])
    for (const key of plain(en)) expect(placeholders(texts[key] ?? ''), key).toEqual(placeholders(english[key] ?? ''));
});
