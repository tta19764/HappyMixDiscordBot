import { useSyncExternalStore } from 'react';

const query = () => matchMedia('(prefers-reduced-motion: reduce)');

/** Whether this person asked their computer for less motion. */
export const useStill = () =>
  useSyncExternalStore(
    (listener) => {
      const motion = query();
      motion.addEventListener('change', listener);
      return () => motion.removeEventListener('change', listener);
    },
    () => query().matches,
  );
