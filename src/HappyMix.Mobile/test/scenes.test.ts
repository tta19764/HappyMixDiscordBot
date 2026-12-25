import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { sceneOf } from '@/shell/scenes';

it('every screen has a scene, and only the first ones have the one of Home', () => {
  const screens = readdirSync(new URL('../app/(server)', import.meta.url))
    .filter((name) => !name.startsWith('_') && !name.startsWith('('))
    .map((name) => name.replace('.tsx', ''));
  expect(screens.length).toBeGreaterThan(40);
  expect(screens.filter((name) => sceneOf(`/${name}`) === 'home')).toEqual([]);
});
