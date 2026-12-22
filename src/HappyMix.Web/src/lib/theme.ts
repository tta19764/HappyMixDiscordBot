import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';

/** The cookie the old site uses, so both sites always look the same. */
const cookie = 'hm_theme';
const listeners = new Set<() => void>();

export function readTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

export function setTheme(theme: Theme) {
  const root = document.documentElement;
  const secure = location.protocol === 'https:' ? '; secure' : '';
  if (theme === 'system') {
    delete root.dataset.theme;
    // biome-ignore lint/suspicious/noDocumentCookie: the server reads this cookie; the Cookie Store API isn't everywhere yet.
    document.cookie = `${cookie}=; path=/; max-age=0`;
  } else {
    root.dataset.theme = theme;
    // biome-ignore lint/suspicious/noDocumentCookie: as above.
    document.cookie = `${cookie}=${theme}; path=/; max-age=31536000; samesite=lax${secure}`;
  }
  for (const listener of listeners) listener();
}

/** What is on screen now, whoever chose it. */
export const shownTheme = () => {
  const theme = readTheme();
  if (theme !== 'system') return theme;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
};

export const useTheme = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, readTheme);
