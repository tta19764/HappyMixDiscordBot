import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Language, TextKey } from './i18n';

export type Text = (key: TextKey, ...values: (string | number)[]) => string;

/** t('Key', a, b) fills {0} and {1}. t.count('Key', n, …) picks the plural form for n; {0} is n unless values are given. */
export function useText() {
  const { t, i18n } = useTranslation();
  return useMemo(() => {
    const text: Text = (key, ...values) => t(key, { ...values });
    return Object.assign(text, {
      count: (key: TextKey, count: number, ...values: (string | number)[]) =>
        t(key, { count, ...(values.length > 0 ? values : [count]) }),
      language: i18n.language as Language,
    });
  }, [t, i18n.language]);
}

export type T = ReturnType<typeof useText>;
