import { useQuery } from '@tanstack/react-query';
import type { AreaKey } from './nav';
import { useServer } from './ServerContext';

/** The numbers next to the menu's areas. */
export function useCounts() {
  const { data } = useQuery(useServer().queries.navigation);
  return {
    coins: data?.coins ?? null,
    of: (area: AreaKey) => (data && (area === 'plan' || area === 'groups' || area === 'admin') ? data[area] : 0),
  };
}
