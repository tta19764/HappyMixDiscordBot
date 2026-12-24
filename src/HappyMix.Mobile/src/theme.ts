import { useColorScheme } from 'react-native';
import { type Scheme, schemes } from '@/lib/schemes';
import { type Colors, palettes } from './palettes';
import { useSettings } from './session';

export type { Colors };

export const themes = ['system', ...schemes.map(({ value }) => value)] as const;
export type Theme = 'system' | Scheme['value'];
export const isTheme = (value: string | null | undefined): value is Theme => themes.some((theme) => theme === value);

export function useTheme() {
  const system = useColorScheme();
  const { theme } = useSettings();
  const shown = theme === 'system' ? (system === 'light' ? 'light' : 'dark') : theme;
  return { dark: schemes.find(({ value }) => value === shown)?.base !== 'light', colors: palettes[shown] };
}
export const useColors = () => useTheme().colors;

/** A colour by the site's name for it; it calls the warning one amber. */
export const named = (colors: Colors, name: string): string | undefined =>
  name === 'amber' ? colors.warn : colors[name as keyof Colors];

/** The same colour for the same id every time, as on the site. */
export function colorOf(colors: Colors, id: string) {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  const all = [colors.sky, colors.pink, colors.warn, colors.coral, colors.mint, colors.violet];
  return all[sum % all.length] as string;
}
