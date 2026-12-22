import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Loads what the page shows again. A first load still on its way may carry the state from before the change, and
 * invalidating alone would join it, so it is waited for and then done once more.
 */
export async function renew(cache: QueryClient, queryKey: QueryKey) {
  const first = cache
    .getQueryCache()
    .findAll({ queryKey, type: 'active' })
    .filter(({ state }) => state.data === undefined && state.fetchStatus === 'fetching');
  await Promise.all([
    cache.invalidateQueries({ queryKey }),
    ...first.map(async (query) => {
      await query.promise?.catch(() => undefined);
      await cache.invalidateQueries({ queryKey: query.queryKey, exact: true });
    }),
  ]);
}
