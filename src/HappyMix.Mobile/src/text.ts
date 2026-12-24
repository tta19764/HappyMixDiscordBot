import en from '@/texts/en.json';
import ru from '@/texts/ru.json';
import uk from '@/texts/uk.json';

export const languages = { en: 'English', uk: 'Українська', ru: 'Русский' } as const;
export type Language = keyof typeof languages;
type PluralKey<K extends string> = K extends `${infer Base}_other` ? Base : never;
/** Every text key; plural forms (Members_one, Members_few…) are asked for without their ending. */
export type TextKey = keyof typeof en | PluralKey<keyof typeof en>;

const texts: Record<Language, Record<string, string>> = { en, uk, ru };

export const isLanguage = (value: string | null | undefined): value is Language => !!value && value in languages;

/** The plural form of a whole number. The phone's engine has no Intl.PluralRules. */
export function pluralForm(language: Language, count: number): 'one' | 'few' | 'many' | 'other' {
  const n = Math.abs(count);
  if (!Number.isInteger(n)) return 'other';
  if (language === 'en') return n === 1 ? 'one' : 'other';
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return 'one';
  return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 'few' : 'many';
}

const fill = (text: string, values: (string | number)[]) =>
  text.replace(/\{(\d+)\}/g, (match, index) => String(values[Number(index)] ?? match));

/** t('Key', a, b) fills {0} and {1}; t.count('Key', n, …) picks the plural form for n. */
export function createText(language: Language) {
  const find = (key: string) => texts[language][key];
  const text = (key: TextKey, ...values: (string | number)[]) => fill(find(key) ?? key, values);
  return Object.assign(text, {
    language,
    count: (key: TextKey, count: number, ...values: (string | number)[]) =>
      fill(
        find(`${key}_${pluralForm(language, count)}`) ?? find(`${key}_other`) ?? key,
        values.length > 0 ? values : [count],
      ),
  });
}

export type T = ReturnType<typeof createText>;
