import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { readTheme, schemes, setTheme, shownBase } from './theme';

const css = readFileSync('src/themes.css', 'utf8').replace(/\r/g, '');
const colors = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/--hm-([\w-]+): (#[0-9a-f]{6});/g)].map((match) => [match[1], match[2]]),
  );
};
const light = (color: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [low = 0, high = 0] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const grounds = ['bg', 'surface', 'surface-2', 'hover'];
const pairs: [ink: string, ground: string][] = [
  ...['text', 'text-muted', 'text-subtle', 'mint', 'danger', 'warn', 'inherit'].flatMap((ink) =>
    grounds.map((ground): [string, string] => [ink, ground]),
  ),
  ...['sky', 'pink', 'amber', 'coral', 'mint', 'violet', 'slate'].map((name): [string, string] => [
    `c-${name}`,
    'surface',
  ]),
  ...['side-ink', 'side-muted', 'side-count'].flatMap((ink) =>
    ['side', 'side-hover', 'side-active'].map((ground): [string, string] => [ink, ground]),
  ),
  ...['mint', 'danger', 'warn', 'inherit'].map((name): [string, string] => [name, `${name}-tint`]),
  ['brand-ink', 'brand'],
  ['brand-ink', 'brand-hover'],
  ['mint-ink', 'mint-fill'],
];

describe('colour schemes', () => {
  const house = { dark: '[data-scheme="night"]', light: '[data-scheme="sand"]' };
  it.each(schemes)('$value is easy to read', ({ value, base, name }) => {
    const own = colors(name ? `[data-theme="${base}"][data-scheme="${value}"]` : house[base]);
    expect(Object.keys(own).sort()).toEqual(Object.keys(colors(house.dark)).sort());
    const poor = pairs
      .map(([ink, ground]) => ({ ink, ground, ratio: contrast(own[ink] ?? '', own[ground] ?? '') }))
      .filter(({ ratio }) => !(ratio >= 4.5));
    expect(poor).toEqual([]);
    // Names in rented colors (looks.css mixes 70% of the color into the text color).
    const mix = (name: string) => {
      const part = (color: string, at: number) => Number.parseInt(color.slice(at, at + 2), 16);
      const parts = [1, 3, 5].map((at) => part(own[`c-${name}`] ?? '', at) * 0.7 + part(own.text ?? '', at) * 0.3);
      return `#${parts.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
    };
    const faint = ['sky', 'pink', 'amber', 'coral', 'mint', 'violet'].flatMap((name) =>
      grounds
        .map((ground) => ({ name, ground, ratio: contrast(mix(name), own[ground] ?? '') }))
        .filter(({ ratio }) => ratio < 4.5),
    );
    expect(faint).toEqual([]);
    // Names on a nameplate: 20% of a color in the ground, and 40% of the color in the name.
    const blend = (a: string, b: string, share: number) =>
      `#${[1, 3, 5]
        .map(
          (at) =>
            Number.parseInt(a.slice(at, at + 2), 16) * share + Number.parseInt(b.slice(at, at + 2), 16) * (1 - share),
        )
        .map((value) => Math.round(value).toString(16).padStart(2, '0'))
        .join('')}`;
    // The signs and plans of Phasmophobia: an icon on 18% of its color, one cut out of its color, and the name of a
    // room on up to 32% of the room's color.
    const poorSigns = ['sky', 'pink', 'amber', 'coral', 'mint', 'violet', 'slate'].filter((name) => {
      const color = own[`c-${name}`] ?? '';
      return !(
        contrast(color, blend(color, own.surface ?? '', 0.18)) >= 3 &&
        contrast(own.bg ?? '', color) >= 4.5 &&
        contrast(own.text ?? '', blend(color, own.sunken ?? '', 0.32)) >= 4.5
      );
    });
    expect(poorSigns).toEqual([]);
    const names = ['sky', 'pink', 'amber', 'coral', 'mint', 'violet'].map((name) => own[`c-${name}`] ?? '');
    const poorPlates = names.flatMap((plate) =>
      names
        .map((ink) => contrast(blend(ink, own.text ?? '', 0.4), blend(plate, own.surface ?? '', 0.2)))
        .filter((ratio) => ratio < 4.5),
    );
    expect(poorPlates).toEqual([]);
    // One's own name in the side menu: 35% of the color in that menu's ink.
    const side = ['side', 'side-hover'].flatMap((ground) =>
      names.map((ink) => contrast(blend(ink, own['side-ink'] ?? '', 0.35), own[ground] ?? '')),
    );
    expect(side.filter((ratio) => ratio < 4.5)).toEqual([]);
    // The keyboard's focus ring needs less.
    for (const ground of ['bg', 'surface']) expect(contrast(own.focus ?? '', own[ground] ?? '')).toBeGreaterThan(3);
  });
});

describe('choosing one', () => {
  afterEach(() => setTheme('system'));

  it('keeps light or dark for the sign-in page next to the scheme', () => {
    setTheme('dracula');
    expect(readTheme()).toBe('dracula');
    expect(document.cookie).toContain('hm_theme=dark');
    expect(document.cookie).toContain('hm_scheme=dracula');
    setTheme('light');
    expect(readTheme()).toBe('light');
    expect(document.cookie).not.toContain('hm_scheme');
  });

  it('ignores a scheme of the other side', () => {
    setTheme('dracula');
    document.documentElement.dataset.theme = 'light';
    expect(readTheme()).toBe('light');
    expect(shownBase()).toBe('light');
  });
});
