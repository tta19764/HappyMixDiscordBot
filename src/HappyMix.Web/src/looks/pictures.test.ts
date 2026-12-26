import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { effects } from './effects';
import { frames } from './frames';

const files = readdirSync('src/looks/pictures').flatMap((file) => file.match(/^(.*)\.webp$/)?.[1] ?? []);
const drawn = [
  ...Object.values(frames).flatMap((layers) => layers.map(({ picture }) => picture)),
  ...Object.values(effects).flatMap(({ ground, things, bands = [] }) =>
    [...(ground ? [ground] : []), ...things, ...bands].map(({ picture }) => picture),
  ),
];

it('has every picture that a frame or an effect asks for', () => {
  expect(drawn.filter((picture) => !files.includes(picture))).toEqual([]);
});

it('has no picture that nothing asks for', () => {
  const others = ['sun'];
  expect(files.filter((file) => !drawn.includes(file) && !others.includes(file) && !/^plate-/.test(file))).toEqual([]);
});
