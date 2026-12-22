import type { PadSound } from '@/api/generated';

export const orders = ['plays', 'name', 'price'] as const;
export type Order = (typeof orders)[number];

/** The sounds whose name has the text, in the chosen order; equal ones by name. */
export function arrange(sounds: PadSound[], text: string, order: Order) {
  const search = text.trim().toLocaleLowerCase();
  const name = (one: PadSound, other: PadSound) => one.name.localeCompare(other.name);
  return sounds
    .filter((sound) => sound.name.toLocaleLowerCase().includes(search))
    .sort((one, other) => {
      if (order === 'plays') return other.plays - one.plays || name(one, other);
      if (order === 'price') return one.price - other.price || name(one, other);
      return name(one, other);
    });
}
