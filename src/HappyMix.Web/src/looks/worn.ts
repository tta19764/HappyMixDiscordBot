import { createContext, use, useSyncExternalStore } from 'react';
import type { LookKind, WornLooks } from '@/api/generated';

/** What someone wears. Pictures and names ask here, so trying a look on only changes the answer around a preview. */
export const Worn = createContext<(id: string) => WornLooks | null>(() => null);
export const useWorn = (id: string) => use(Worn)(id);

export const nothing: WornLooks = { frame: null, badge: null, name: null, font: null, plate: null, effect: null };

/** The texts and classes of a look are named after its id: frame-gold, Look_frame_gold. */
export const lookText = <Id extends string>(id: Id) => `Look_${id.replace('-', '_')}` as `Look_frame_gold`;

export const kinds = ['frame', 'badge', 'name', 'font', 'plate', 'effect'] as const satisfies LookKind[];

const stored = 'hm-looks-others';
const listeners = new Set<() => void>();
const read = () => {
  try {
    return localStorage.getItem(stored) !== 'off';
  } catch {
    return true;
  }
};

/** Whether this browser shows what other people wear. */
export const useOthersLooks = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);

export function showOthersLooks(on: boolean) {
  try {
    localStorage.setItem(stored, on ? 'on' : 'off');
  } catch {
    // Without storage the choice can't be kept.
  }
  for (const listener of listeners) listener();
}
