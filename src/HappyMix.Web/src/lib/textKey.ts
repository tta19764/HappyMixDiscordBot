import type en from '@/texts/en.json';

/** Every text key; plural forms (Members_one, Members_few…) are asked for without their ending. The app uses it too. */
export type TextKey = keyof typeof en | PluralKey<keyof typeof en>;
type PluralKey<K extends string> = K extends `${infer Base}_other` ? Base : never;

/** What t('Key', a, b) of the site and of the app have in common, for code they share. */
export type Text = (key: TextKey, ...values: (string | number)[]) => string;
