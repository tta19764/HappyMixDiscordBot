import { expect, test } from 'vitest';
import type { PadSound } from '@/api/generated';
import { arrange } from './sounds';

const sound = (name: string, plays: number, price: number) => ({ id: name, name, plays, price }) as PadSound;
const all = [sound('Horn', 3, 5), sound('Applause', 3, 10), sound('Drum', 9, 0)];
const names = (sounds: PadSound[]) => sounds.map(({ name }) => name);

test('sounds are found by a part of the name and stand in the chosen order', () => {
  expect(names(arrange(all, '', 'plays'))).toEqual(['Drum', 'Applause', 'Horn']);
  expect(names(arrange(all, '', 'name'))).toEqual(['Applause', 'Drum', 'Horn']);
  expect(names(arrange(all, '', 'price'))).toEqual(['Drum', 'Horn', 'Applause']);
  expect(names(arrange(all, ' HO', 'plays'))).toEqual(['Horn']);
});
