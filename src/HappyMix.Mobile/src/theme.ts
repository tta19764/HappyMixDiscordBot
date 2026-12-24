import { useColorScheme } from 'react-native';
import { useSettings } from './session';

/** Night and Sand, the site's two own themes (themes.css). */
const night = {
  bg: '#121417',
  surface: '#1a1d21',
  surface2: '#22262b',
  border: '#2c3036',
  borderStrong: '#3d424a',
  text: '#ece8e0',
  muted: '#b8b4ab',
  subtle: '#a6a299',
  brand: '#ece8e0',
  brandInk: '#121417',
  mint: '#72ddb4',
  mintTint: '#15302a',
  danger: '#ff8a7e',
  dangerTint: '#3a1a17',
  warn: '#f2b64b',
  warnTint: '#33280f',
  sky: '#6cb8f2',
  pink: '#ee8ec6',
  coral: '#f2906f',
  violet: '#afa2ff',
  slate: '#b9c1cc',
};
export type Colors = typeof night;
const sand: Colors = {
  bg: '#e2daca',
  surface: '#ece5d6',
  surface2: '#e4dcca',
  border: '#cdc2ac',
  borderStrong: '#b3a78f',
  text: '#211d17',
  muted: '#463f35',
  subtle: '#575044',
  brand: '#211d17',
  brandInk: '#f1ebdf',
  mint: '#0a6a4a',
  mintTint: '#d5e2d0',
  danger: '#a32d1b',
  dangerTint: '#f0d9cc',
  warn: '#7e5100',
  warnTint: '#eedfc0',
  sky: '#1c5d93',
  pink: '#992a67',
  coral: '#a23c1c',
  violet: '#57409c',
  slate: '#4b5563',
};

export const themes = ['system', 'dark', 'light'] as const;
export type Theme = (typeof themes)[number];

export function useTheme() {
  const system = useColorScheme();
  const { theme } = useSettings();
  const dark = theme === 'system' ? system !== 'light' : theme === 'dark';
  return { dark, colors: dark ? night : sand };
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
