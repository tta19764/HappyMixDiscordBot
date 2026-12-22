import { expect, test } from 'vitest';
import { arrange } from './arrange';

const areas = {
  yours: 'full',
  needs: 'full',
  next: 'main',
  groups: 'main',
  voice: 'side',
  free: 'side',
  clips: 'full',
} as const;
const rows = (...keys: (keyof typeof areas)[]) =>
  arrange(keys, (key) => areas[key]).map((row) =>
    row.kind === 'full' ? row.item : `${row.kind}: ${row.items.join(' ')}`,
  );

test('blocks between full-width ones share a row with two columns', () => {
  expect(rows('yours', 'needs', 'next', 'voice', 'groups', 'clips')).toEqual([
    'yours',
    'needs',
    'columns: next voice groups',
    'clips',
  ]);
});

test('a full-width block in the middle splits the columns', () => {
  expect(rows('next', 'voice', 'clips', 'free')).toEqual(['columns: next voice', 'clips', 'side: free']);
});

test('one kind of column takes the whole width', () => {
  expect(rows('next', 'groups')).toEqual(['main: next groups']);
  expect(rows()).toEqual([]);
});
