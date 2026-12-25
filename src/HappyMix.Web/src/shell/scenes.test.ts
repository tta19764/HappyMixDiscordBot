import { expect, it } from 'vitest';
import { areas, homeHref } from './nav';
import { keyframes } from './Scene';
import { type Move, moves, type Part, sceneOf, scenes, stage, takeStage } from './scenes';

it('every page of the menu has a scene of its own', () => {
  const shared = new Set(['links']);
  const names = areas('1')
    .flatMap((area) => area.pages)
    .map((page) => sceneOf(page.href.slice(homeHref('1').length)));
  const own = names.filter((name) => !shared.has(name));
  expect(new Set(own).size).toBe(own.length);
});

it.each([
  ['', 'home'],
  ['/groups/5/stats', 'groups'],
  ['/people/123', 'me'],
  ['/people', 'people'],
  ['/me/accounts', 'links'],
  ['/settings/members', 'people'],
  ['/something-new', 'home'],
])('%s shows %s', (address, name) => expect(sceneOf(address)).toBe(name));

it('parts turn around a point of the scene, and no two are the same', () => {
  for (const parts of Object.values(scenes) as Part[][]) {
    expect(new Set(parts.map((part) => part.d + part.move)).size).toBe(parts.length);
    for (const { at: [x, y] = [0, 0], late = 0 } of parts) {
      expect(x >= 0 && x <= stage.width && y >= 0 && y <= stage.height).toBe(true);
      expect(late >= 0 && late < 1).toBe(true);
    }
  }
});

it('every move has steps to play', () => {
  for (const move of Object.values(moves) as Move[]) expect(keyframes(move).length).toBeGreaterThan(1);
});

it('one part of a page plays at a time', () => {
  const leave = takeStage('votes');
  expect(takeStage('votes')).toBeUndefined();
  expect(takeStage('events')).toBeDefined();
  leave?.();
  expect(takeStage('votes')).toBeDefined();
});
