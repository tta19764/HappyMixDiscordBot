import { createContext, use, useSyncExternalStore } from 'react';
import type { WornLooks } from '@/api/generated';

/** What someone wears. Pictures and names ask here, so trying a look on only changes the answer around a preview. */
export const Worn = createContext<(id: string) => WornLooks | null>(() => null);
export const useWorn = (id: string) => use(Worn)(id);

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
