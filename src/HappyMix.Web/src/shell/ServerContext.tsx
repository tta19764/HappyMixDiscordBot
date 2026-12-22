import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, use, useMemo } from 'react';
import type { Person, ServerDetails, Session } from '@/api/generated';
import { type ServerQueries, serverQueries } from '@/api/queries';
import { type Format, useFormatIn } from '@/lib/format';
import { useText } from '@/lib/useText';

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
      person: (id) => people?.get(id) ?? { id, name: people ? t('SomeoneWhoLeft') : '…', avatarUrl: null },
    }),
    [server, session, queries, format, people, t],
  );
  return <Context value={value}>{children}</Context>;
}

export function useServer() {
  const value = use(Context);
  if (!value) throw new Error('useServer needs a ServerProvider.');
  return value;
}
