import { createContext, use } from 'react';
import type { WornLooks } from '@/api/generated';
import { keptSwitch } from '@/lib/keptSwitch';

/** What someone wears. Pictures and names ask here, so trying a look on only changes the answer around a preview. */
export const Worn = createContext<(id: string) => WornLooks | null>(() => null);
export const useWorn = (id: string) => use(Worn)(id);

/** Whether this browser shows what other people wear. */
export const { useIsOn: useOthersLooks, turn: showOthersLooks } = keptSwitch('hm-looks-others');
