import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { ServerDetails, Session } from '@/api/generated';
import { startTexts } from '@/lib/i18n';
import { ServerProvider } from '@/shell/ServerContext';

const server: ServerDetails = {
  id: '1',
  name: 'Test server',
  iconUrl: null,
  memberCount: 3,
  administrator: false,
  canModerate: false,
  timeZone: 'Europe/Kyiv',
};
const session: Session = { userId: '10', botOwner: false, language: 'en', csrfToken: 'token', lastServerId: '1' };

/** Renders part of a page as a member of a server, in English. Requests never leave the test; `fill` gives answers. */
export async function renderInServer(content: ReactNode, fill?: (queries: QueryClient) => void) {
  await startTexts();
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  fill?.(queries);
  return render(
    <QueryClientProvider client={queries}>
      <ServerProvider server={server} session={session}>
        {content}
      </ServerProvider>
    </QueryClientProvider>,
  );
}
