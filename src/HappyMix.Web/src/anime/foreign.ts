import { useSyncExternalStore } from 'react';

const stored = 'hm-anime-foreign';
const listeners = new Set<() => void>();
const read = () => {
  try {
    return localStorage.getItem(stored) === 'on';
  } catch {
    return false;
  }
};

/** Whether this browser shows Chinese and Korean titles too. */
export const useForeign = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);

export function showForeign(on: boolean) {
  try {
    localStorage.setItem(stored, on ? 'on' : 'off');
  } catch {
    // Without storage the choice can't be kept.
  }
  for (const listener of listeners) listener();
}
