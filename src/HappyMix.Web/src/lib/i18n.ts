import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import type en from '@/texts/en.json';

export const languages = { en: 'English', uk: 'Українська', ru: 'Русский' } as const;
export type Language = keyof typeof languages;
/** Every text key; plural forms (Members_one, Members_few…) are asked for without their ending. */
export type TextKey = keyof typeof en | PluralKey<keyof typeof en>;
type PluralKey<K extends string> = K extends `${infer Base}_other` ? Base : never;

const load: Record<Language, () => Promise<{ default: Record<string, string> }>> = {
  en: () => import('@/texts/en.json'),
  uk: () => import('@/texts/uk.json'),
  ru: () => import('@/texts/ru.json'),
};

export const isLanguage = (value: string): value is Language => value in languages;

/** Starts with the page's language, which the server sets from the same cookie as the old site. */
export async function startTexts(language = document.documentElement.lang) {
  const lng = isLanguage(language) ? language : 'en';
  await i18next.use(initReactI18next).init({
    lng,
    fallbackLng: false,
    keySeparator: false,
    nsSeparator: false,
    // The .resx texts have .NET placeholders: {0}, {1}. React escapes them.
    interpolation: { prefix: '{', suffix: '}', escapeValue: false },
    resources: { [lng]: { translation: (await load[lng]()).default } },
  });
}

export async function switchTexts(language: Language) {
  if (!i18next.hasResourceBundle(language, 'translation'))
    i18next.addResourceBundle(language, 'translation', (await load[language]()).default);
  await i18next.changeLanguage(language);
  document.documentElement.lang = language;
}
