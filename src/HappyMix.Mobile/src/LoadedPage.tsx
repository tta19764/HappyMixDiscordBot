import type { UseQueryResult } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { BackButton, Loaded, Screen } from './ui';

/** A page that draws its own screen once its data is here; until then this one has the way back. */
export function LoadedPage<D>({
  query,
  back,
  children,
}: {
  query: UseQueryResult<D>;
  back: Href;
  children: (data: D) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to={back} />
      <Loaded query={query}>{() => null}</Loaded>
    </Screen>
  );
}
