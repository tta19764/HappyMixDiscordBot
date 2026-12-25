import { expect, test } from 'vitest';
import type { GhostEntry } from '@/api/generated';
import { impossible, judge } from './fit';

const ghost = (id: string, evidence: string[], shown: GhostEntry['shown'], more: object = {}) =>
  ({
    ghost: { id, name: id, evidence, forcedEvidence: [], extraEvidence: [], ...more },
    shown,
  }) as unknown as GhostEntry;
const spirit = ghost(
  'spirit',
  ['emf', 'spiritbox', 'writing'],
  [
    { count: 3, forced: true, sets: [['emf', 'spiritbox', 'writing']] },
    { count: 1, forced: true, sets: [['emf'], ['spiritbox'], ['writing']] },
  ],
);
const goryo = ghost(
  'goryo',
  ['dots', 'emf', 'uv'],
  [
    { count: 3, forced: true, sets: [['dots', 'emf', 'uv']] },
    { count: 1, forced: true, sets: [['dots']] },
  ],
  { forcedEvidence: ['dots'] },
);
const all = { count: 3, forced: true };
const one = { count: 1, forced: true };

test('found evidence leaves only ghosts that show it', () => {
  expect(judge(spirit, { emf: 'found' }, all)).toMatchObject({
    possible: true,
    left: ['spiritbox', 'writing'],
    matches: 1,
  });
  expect(judge(goryo, { writing: 'found' }, all)).toMatchObject({
    possible: false,
    reason: { why: 'lacks', evidence: 'writing' },
  });
});

test('missing evidence rules a ghost out only when it would have to show it', () => {
  expect(judge(spirit, { emf: 'none' }, all).reason).toEqual({ why: 'has', evidence: 'emf' });
  expect(judge(spirit, { emf: 'none' }, one)).toMatchObject({ possible: true, left: ['spiritbox', 'writing'] });
  expect(judge(goryo, { dots: 'none' }, one).reason).toEqual({ why: 'forced', evidence: 'dots' });
  expect(judge(spirit, { emf: 'found', writing: 'found' }, one).reason).toEqual({ why: 'count' });
});

test('something a ghost never does rules it out, after the evidence', () => {
  const seen = [{ id: 'moved', rulesOut: ['goryo'] }];
  expect(judge(goryo, {}, all, seen)).toMatchObject({ possible: false, reason: { why: 'seen', sighting: 'moved' } });
  expect(judge(goryo, { writing: 'found' }, all, seen).reason?.why).toBe('lacks');
  expect(judge(spirit, {}, all, seen).possible).toBe(true);
  expect(impossible([spirit, goryo], ['dots'], {}, all, seen)).toEqual(['dots']);
});

test('evidence no possible ghost has is known to be useless', () => {
  expect(impossible([spirit, goryo], ['emf', 'dots', 'uv', 'orb', 'writing'], { emf: 'found' }, all)).toEqual(['orb']);
  expect(impossible([spirit, goryo], ['dots', 'writing'], { spiritbox: 'found' }, all)).toEqual(['dots']);
});
