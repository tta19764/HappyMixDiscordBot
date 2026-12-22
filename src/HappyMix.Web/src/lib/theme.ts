import { useSyncExternalStore } from 'react';

type Base = 'light' | 'dark';

/**
 * The colour schemes in the order of the picker. Their colours are in themes.css. `name` is a known theme's own name,
 * which search finds in every language; the shown one is the text Theme_{value}.
 */
export const schemes = [
  { value: 'dark', base: 'dark', name: null },
  { value: 'dracula', base: 'dark', name: 'Dracula' },
  { value: 'one-dark', base: 'dark', name: 'One Dark' },
  { value: 'tokyo-night', base: 'dark', name: 'Tokyo Night' },
  { value: 'mocha', base: 'dark', name: 'Catppuccin Mocha' },
  { value: 'nord', base: 'dark', name: 'Nord' },
  { value: 'gruvbox', base: 'dark', name: 'Gruvbox' },
  { value: 'monokai', base: 'dark', name: 'Monokai' },
  { value: 'light', base: 'light', name: null },
  { value: 'latte', base: 'light', name: 'Catppuccin Latte' },
  { value: 'github-light', base: 'light', name: 'GitHub Light' },
  { value: 'solarized-light', base: 'light', name: 'Solarized Light' },
] as const satisfies { value: string; base: Base; name: string | null }[];

export type Scheme = (typeof schemes)[number];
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

/** The old site knows only light and dark, so that goes in the cookie it reads and the scheme in one of its own. */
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
