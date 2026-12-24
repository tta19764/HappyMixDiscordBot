import { expect, test } from 'vitest';
import { shineAt, slideAt } from '../src/moving';

const [ink, light] = ['#ffffff', '#ff0000'];

test('a light passes over the whole name once a round', () => {
  for (const moment of [0, 0.29, 0.85, 1])
    for (const place of [0, 0.5, 1]) expect(shineAt([ink, light], place, moment)).toBe(ink);
  expect(shineAt([ink, light], 0.5, 0.55)).toBe(light);
  const first = [0, 0.5, 1].map((place) =>
    Array.from({ length: 100 }, (_, index) => index / 100).find(
      (moment) => shineAt([ink, light], place, moment) === light,
    ),
  );
  expect(first).toEqual([...first].sort());
  expect(first).not.toContain(undefined);
});

test('sliding colors end a round where they began', () => {
  const colors = ['#ff0000', '#00ff00', '#0000ff'];
  expect(slideAt(colors, 0.4, 1)).toBe(slideAt(colors, 0.4, 0));
  expect(slideAt(colors, 0, 0)).toBe('#ff0000');
  expect(slideAt(colors, 0.4, 0.5)).not.toBe(slideAt(colors, 0.4, 0));
});
