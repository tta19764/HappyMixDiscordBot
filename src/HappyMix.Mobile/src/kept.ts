import { type DehydratedState, dehydrate, hydrate, type QueryClient } from '@tanstack/react-query';

/** What the file can hold; more than that would make opening the app slow again. */
const most = 1_500_000;
const days = 7;

/** Parts that are large, for few people, or only true at one moment. */
const passing = new Set(['logs', 'developer', 'search', 'change']);

interface Kept {
  version: string;
  at: number;
  queries: DehydratedState['queries'];
}

const write = (_: string, value: unknown) => (value instanceof Map ? { $map: [...value] } : value);
const read = (_: string, value: unknown) =>
  value && typeof value === 'object' && '$map' in value ? new Map(value.$map as [unknown, unknown][]) : value;

/** What the screens showed last, as text; the newest answers first, as many as fit. */
export function pack(queries: QueryClient, version: string, now = Date.now()): string {
  const { queries: all } = dehydrate(queries, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: ({ queryKey, state }) =>
      state.status === 'success' &&
      state.data !== undefined &&
      queryKey[0] !== 'push' &&
      !queryKey.some((part) => passing.has(part as string)),
  });
  const kept: Kept = { version, at: now, queries: [] };
  let size = 0;
  for (const query of all.sort((one, other) => other.state.dataUpdatedAt - one.state.dataUpdatedAt)) {
    const { length } = JSON.stringify(query, write);
    if (size + length > most) continue;
    size += length;
    kept.queries.push(query);
  }
  return JSON.stringify(kept, write);
}

/** Puts it back. Everything counts as old, so each screen shows it at once and asks for the present state. */
export function unpack(queries: QueryClient, text: string, version: string, now = Date.now()) {
  const kept = JSON.parse(text, read) as Kept;
  if (kept.version !== version || now - kept.at > days * 86_400_000 || kept.at > now) return;
  hydrate(queries, {
    mutations: [],
    queries: kept.queries.map((query) => ({ ...query, state: { ...query.state, isInvalidated: true } })),
  });
}
