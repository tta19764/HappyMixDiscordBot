import { useSyncExternalStore } from 'react';

/** A choice this browser remembers; until somebody makes it, it is on, or as told. */
export function keptSwitch(stored: string, first = true) {
  const listeners = new Set<() => void>();
  const read = () => {
    try {
      return (localStorage.getItem(stored) ?? (first ? 'on' : 'off')) !== 'off';
    } catch {
      return first;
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
