import type { ParcelPhase } from '@/api/generated';
import type { Tone } from '@/components/ui';

export { byUrgency, nameOf, parcelParts, spaced, stepOf } from './rules';

export const phaseTones: Record<ParcelPhase, Tone> = {
  notFound: 'plain',
  created: 'plain',
  moving: 'info',
  courier: 'info',
  ready: 'good',
  received: 'good',
  problem: 'warn',
};
