import type { Format } from '../format';
import type { T } from '../text';

/** A length of time in its largest whole unit: 7 days, 12 h, 90 min. */
export const amount = (t: T, format: Pick<Format, 'span'>, minutes: number) =>
  minutes >= 2880 && minutes % 1440 === 0 ? t.count('Stat_Days', minutes / 1440) : format.span(minutes);

/** Things that belong together, in the order they first come. The phone's engine has no Map.groupBy. */
export function grouped<Item, Key>(items: Item[], keyOf: (item: Item) => Key): [Key, Item[]][] {
  const groups = new Map<Key, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const known = groups.get(key);
    if (known) known.push(item);
    else groups.set(key, [item]);
  }
  return [...groups];
}
