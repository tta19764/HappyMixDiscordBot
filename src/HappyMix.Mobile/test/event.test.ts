import { expect, test } from 'vitest';
import { augmentKey } from '@/features/dota-event/advice';
import {
  allPoints,
  firstRun,
  heroes,
  readRun,
  runKept,
  souvenirs,
  withBought,
  withDone,
} from '@/features/dota-event/event';
import { featureGames, tabsFor } from '@/features/games';

test('the phone can keep a run of the event', () => {
  // SecureStore refuses other keys, and warns about longer values.
  expect(runKept).toMatch(/^[\w.-]+$/);
  let busy = withDone(firstRun, 0);
  for (const hero of heroes.slice(0, 4)) {
    busy = { ...busy, hero: hero.key };
    for (const { item } of hero.low.items) busy = withBought(busy, item);
  }
  busy = {
    ...busy,
    points: allPoints,
    opened: heroes.filter(({ cogs }) => cogs > 0).map(({ key }) => key),
    team: heroes.slice(0, 3).map(({ key }) => key),
    souvenirs: souvenirs.slice(0, 8).map(({ key }) => key),
    learned: Object.fromEntries(heroes.slice(0, 2).map(({ key }) => [key, 10])),
    augments: Object.fromEntries(heroes.slice(0, 1).map(({ key, augments }) => [key, augments.map(augmentKey)])),
  };
  const kept = JSON.stringify(busy);
  expect(kept.length).toBeLessThan(2048);
  expect(readRun(kept)).toEqual(busy);
});

test('the games of the app offer the event only while it lasts', () => {
  const dota = featureGames.find(({ key }) => key === 'dota-2');
  const event = dota?.tabs.find(({ key }) => key === 'event');
  expect(event?.shown).toBeTypeOf('function');
  expect(dota && tabsFor(dota, false).some(({ key }) => key === 'event')).toBe(event?.shown?.());
});
