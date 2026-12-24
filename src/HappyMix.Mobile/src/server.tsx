import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, use, useCallback, useMemo } from 'react';
import type { Person, ServerDetails, Session } from '@/api/generated';
import { createFormat, type Format } from './format';
import { useLive } from './live';
import { Worn } from './looks';
import { type ServerQueries, serverQueries } from './queries';
import { useSettings } from './session';
import { createText } from './text';

interface ServerValue {
  server: ServerDetails;
  session: Session;
  queries: ServerQueries;
  format: Format;
  /** The member's name and picture; someone who left has a stand-in name. */
  person: (id: string) => Pick<Person, 'id' | 'name' | 'avatarUrl'>;
}

const Context = createContext<ServerValue | null>(null);

export function useText() {
  const { language } = useSettings();
  return useMemo(() => createText(language), [language]);
}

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
  const { site, othersLooks } = useSettings();
  const queries = useMemo(() => serverQueries(server.id), [server.id]);
  const { data: people } = useQuery(queries.people);
  useLive(site, server.id);
  const value = useMemo<ServerValue>(
    () => ({
      server,
      session,
      queries,
      format: createFormat(t, server.timeZone),
      person: (id) => people?.get(id) ?? { id, name: people ? t('SomeoneWhoLeft') : '…', avatarUrl: null },
    }),
    [server, session, queries, people, t],
  );
  const worn = useCallback(
    (id: string) => (othersLooks || id === session.userId ? (people?.get(id)?.looks ?? null) : null),
    [people, othersLooks, session.userId],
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
