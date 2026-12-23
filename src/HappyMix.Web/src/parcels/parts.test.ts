import { expect, test } from 'vitest';
import type { ParcelCard, ParcelPhase } from '@/api/generated';
import { byUrgency, nameOf, spaced } from './parts';

const parcel = (phase: ParcelPhase, more: Partial<ParcelCard> = {}) =>
  ({
    phase,
    number: '20450000000001',
    label: null,
    contents: null,
    expectedAt: null,
    addedAt: '2026-12-20T10:00:00Z',
    changedAt: '2026-12-20T10:00:00Z',
    ...more,
  }) as ParcelCard;

test('parcels to pick up come first, then trouble, then the soonest', () => {
  const late = parcel('moving', { expectedAt: '2026-12-26T10:00:00Z' });
  const soon = parcel('moving', { expectedAt: '2026-12-24T10:00:00Z' });
  const list = [parcel('notFound'), late, parcel('moving'), soon, parcel('problem'), parcel('ready')];
  expect(list.sort(byUrgency).map((one) => [one.phase, one.expectedAt?.slice(8, 10)])).toEqual([
    ['ready', undefined],
    ['problem', undefined],
    ['moving', '24'],
    ['moving', '26'],
    ['moving', undefined],
    ['notFound', undefined],
  ]);
});

test('a parcel is called by its name, then by what is inside', () => {
  expect(nameOf(parcel('moving', { label: 'Gift', contents: 'Tea' }))).toBe('Gift');
  expect(nameOf(parcel('moving', { contents: 'Tea' }))).toBe('Tea');
  expect(spaced(nameOf(parcel('moving')))).toBe('20 4500 0000 0001');
  expect(spaced('NP00000000123456NPG')).toBe('NP00000000123456NPG');
});
