import type { LookKind, WornLooks } from '@/api/generated';

export const nothing: WornLooks = { frame: null, badge: null, name: null, font: null, plate: null, effect: null };

/** The texts and classes of a look are named after its id: frame-gold, Look_frame_gold. */
export const lookText = <Id extends string>(id: Id) => `Look_${id.replace('-', '_')}` as `Look_frame_gold`;

export const kinds = ['frame', 'badge', 'name', 'font', 'plate', 'effect'] as const satisfies LookKind[];
