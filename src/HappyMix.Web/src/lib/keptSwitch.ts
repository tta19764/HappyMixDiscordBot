import { useSyncExternalStore } from 'react';

/** A choice this browser remembers; it is on until somebody turns it off. */
export function keptSwitch(stored: string) {
  const listeners = new Set<() => void>();
  const read = () => {
    try {
      return localStorage.getItem(stored) !== 'off';
    } catch {
      return true;
    }
  };
  const listen = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    useIsOn: () => useSyncExternalStore(listen, read),
    turn(on: boolean) {
      try {
        localStorage.setItem(stored, on ? 'on' : 'off');
      } catch {
        // Without storage the choice can't be kept.
      }
      for (const listener of listeners) listener();
    },
  };
}
