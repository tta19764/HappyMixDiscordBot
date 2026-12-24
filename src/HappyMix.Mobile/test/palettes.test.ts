import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { schemes } from '@/lib/schemes';
import { palettes } from '../src/palettes';

const css = readFileSync(new URL('../../HappyMix.Web/src/themes.css', import.meta.url), 'utf8');
const own: Record<string, string> = { dark: 'night', light: 'sand' };
/** The names that differ from those in themes.css. */
const names: Record<string, string> = {
  surface2: 'surface-2',
  borderStrong: 'border-strong',
  muted: 'text-muted',
  subtle: 'text-subtle',
  brandInk: 'brand-ink',
  mintTint: 'mint-tint',
  dangerTint: 'danger-tint',
  warnTint: 'warn-tint',
  sky: 'c-sky',
  pink: 'c-pink',
  coral: 'c-coral',
  violet: 'c-violet',
  slate: 'c-slate',
};

it.each(schemes.map(({ value }) => value))('%s has the colours of the site', (scheme) => {
  const block = css.split(`[data-scheme="${own[scheme] ?? scheme}"]`)[1]?.split('}')[0] ?? '';
  const expected = Object.fromEntries(
    Object.keys(palettes[scheme]).map((name) => [
      name,
      new RegExp(`--hm-${names[name] ?? name}: ([^;]+);`).exec(block)?.[1],
    ]),
  );
  expect(palettes[scheme]).toEqual(expected);
});
