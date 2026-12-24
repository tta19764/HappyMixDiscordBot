import { useSyncExternalStore } from 'react';
import { type Scheme, schemes } from './schemes';

export { type Scheme, schemes };

type Base = Scheme['base'];
export type Theme = 'system' | Scheme['value'];

const listeners = new Set<() => void>();

export function readTheme(): Theme {
  const { theme, scheme } = document.documentElement.dataset;
  const known = schemes.find((item) => item.value === scheme && item.base === theme);
  return known?.value ?? (theme === 'light' || theme === 'dark' ? theme : 'system');
}

function remember(name: string, value: string | undefined) {
  const secure = location.protocol === 'https:' ? '; secure' : '';
  // biome-ignore lint/suspicious/noDocumentCookie: the server reads these cookies; the Cookie Store API isn't everywhere yet.
  document.cookie = `${name}=${value ?? ''}; path=/; max-age=${value ? 31536000 : 0}; samesite=lax${secure}`;
}

/** The sign-in page knows only light and dark, so that goes in one cookie and the scheme in another. */
export function setTheme(theme: Theme) {
  const { dataset } = document.documentElement;
  const base = schemes.find((item) => item.value === theme)?.base;
  const scheme = theme === 'system' || theme === base ? undefined : theme;
  if (base) dataset.theme = base;
  else delete dataset.theme;
  if (scheme) dataset.scheme = scheme;
  else delete dataset.scheme;
  remember('hm_theme', base);
  remember('hm_scheme', scheme);
  colorBrowserBar();
  for (const listener of listeners) listener();
}

/** Phones colour the bar around the page. */
export function colorBrowserBar() {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--hm-bg').trim();
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}

/** Whether light or dark is on screen now, whoever chose it. */
export const shownBase = (): Base => {
  const theme = readTheme();
  return (
    schemes.find((item) => item.value === theme)?.base ??
    (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
  );
};

export const useTheme = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, readTheme);
