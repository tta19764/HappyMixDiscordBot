import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, use, useCallback, useMemo } from 'react';
import type { Person, ServerDetails, Session } from '@/api/generated';
import { type ServerQueries, serverQueries } from '@/api/queries';
import { type Format, useFormatIn } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useOthersLooks, Worn } from '@/looks/worn';

interface ServerValue {
  server: ServerDetails;
  session: Session;
  queries: ServerQueries;
  format: Format;
  /** The member's name and picture; someone who left has a stand-in name. */
  person: (id: string) => Person;
}

const Context = createContext<ServerValue | null>(null);

export function ServerProvider({
  server,
  session,
  children,
}: {
  server: ServerDetails;
  session: Session;
  children: ReactNode;
}) {
  const t = useText();
  const format = useFormatIn(server.timeZone);
  const queries = useMemo(() => serverQueries(server.id), [server.id]);
  const { data: people } = useQuery(queries.people);
  const value = useMemo<ServerValue>(
    () => ({
      server,
      session,
      queries,
      format,
      person: (id) => people?.get(id) ?? { id, name: people ? t('SomeoneWhoLeft') : '…', avatarUrl: null, looks: null },
    }),
    [server, session, queries, format, people, t],
  );
  const others = useOthersLooks();
  const worn = useCallback(
    (id: string) => (others || id === session.userId ? (people?.get(id)?.looks ?? null) : null),
    [people, others, session.userId],
  );
  return (
    <Context value={value}>
      <Worn value={worn}>{children}</Worn>
    </Context>
  );
}

export function useServer() {
  const value = use(Context);
  if (!value) throw new Error('useServer needs a ServerProvider.');
  return value;
}
