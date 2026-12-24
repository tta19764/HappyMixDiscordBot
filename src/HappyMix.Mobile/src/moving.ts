import { along } from './color';

/** The color of a name at a place from 0 to 1 while its colors slide by; each moment from 0 to 1 is one round. */
export const slideAt = (colors: readonly string[], place: number, moment: number) =>
  // Twice as wide as the name, and it ends as it starts.
  along([...colors, colors[0] as string], (((place / 2 - moment) % 1) + 1) % 1);

/** The same for a light that passes over the name between 30% and 80% of the round. */
export function shineAt([ink, light]: readonly string[], place: number, moment: number) {
  const part = Math.min(1, Math.max(0, (moment - 0.3) / 0.5));
  const eased = part * part * (3 - 2 * part);
  // The light is in the middle of a strip 2.5 times as wide as the name, which moves from its end to its start.
  const away = Math.abs((place + 1.5 * (1 - eased)) / 2.5 - 0.5);
  return along([light as string, ink as string], (away - 0.02) / 0.08);
}
