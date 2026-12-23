import type { ParcelCard, ParcelPhase } from '@/api/generated';
import type { Tone } from '@/components/ui';

export const parcelParts = [['parcels'], ['notices']];

export const phaseTones: Record<ParcelPhase, Tone> = {
  notFound: 'plain',
  created: 'plain',
  moving: 'info',
  courier: 'info',
  ready: 'good',
  received: 'good',
  problem: 'warn',
};

/** How far along the four steps a parcel is; none when that can't be said. */
export const stepOf: Record<ParcelPhase, number> = {
  notFound: -1,
  created: 0,
  moving: 1,
  courier: 1,
  ready: 2,
  received: 3,
  problem: -1,
};

const order: ParcelPhase[] = ['ready', 'problem', 'courier', 'moving', 'created', 'notFound', 'received'];

/** What needs doing first: parcels to pick up, then those with trouble, then the rest by when they come. */
export const byUrgency = (a: ParcelCard, b: ParcelCard) =>
  order.indexOf(a.phase) - order.indexOf(b.phase) ||
  (a.phase === 'received'
    ? b.changedAt.localeCompare(a.changedAt)
    : (a.expectedAt ?? '9').localeCompare(b.expectedAt ?? '9') || b.addedAt.localeCompare(a.addedAt));

export const nameOf = (parcel: ParcelCard) => parcel.label ?? parcel.contents ?? parcel.number;

/** 20 4501 0000 0015, as on the receipt. */
export const spaced = (number: string) =>
  /^\d{14}$/.test(number) ? number.replace(/^(\d{2})(\d{4})(\d{4})(\d{4})$/, '$1 $2 $3 $4') : number;
