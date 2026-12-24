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

/** The text with a scheme's name. */
export const schemeText = (scheme: Scheme) =>
  scheme.name ? (`Theme_${scheme.value}` as const) : scheme.base === 'dark' ? 'Theme_Dark' : 'Theme_Light';
