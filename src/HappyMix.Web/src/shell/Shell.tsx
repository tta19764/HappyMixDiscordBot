import { Outlet, useLocation, useMatches } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useLive } from '@/lib/live';
import { useText } from '@/lib/useText';
import { PersonCards } from '@/people/PersonCard';
import { LoadingLine } from './LoadingLine';
import { Refused } from './Message';
import { mayOpen } from './nav';
import { PhoneBar, PhoneTop } from './PhoneBars';
import { useServer } from './ServerContext';
import { Sidebar } from './Sidebar';
import { useNextPages } from './useNextPages';

const SearchDialog = lazy(() => import('./SearchDialog'));

/** The frame around every page of a server. */
export function Shell() {
  const t = useText();
  const { server, session } = useServer();
  const { pathname } = useLocation();
  const page = useMatches({ select: (matches) => matches.at(-1)?.routeId });
  const [searching, setSearching] = useState(false);
  // Search loads the first time it is opened.
  const [searched, setSearched] = useState(false);
  useLive(server.id);
  useNextPages();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // By key position, so it also works with a Ukrainian or Russian keyboard layout.
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === 'KeyK') {
        event.preventDefault();
        setSearched(true);
        setSearching((open) => !open);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const search = () => {
    setSearched(true);
    setSearching(true);
  };
  return (
    <div className="isolate flex min-h-dvh">
      <a
        href="#page"
        className="fixed top-2 left-2 z-60 -translate-y-20 rounded-control bg-brand px-4 py-2 text-small font-medium text-brand-ink focus:translate-y-0"
      >
        {t('SkipToContent')}
      </a>
      <LoadingLine />
      <Sidebar onSearch={search} />
      <div className="min-w-0 flex-1">
        <PhoneTop onSearch={search} />
        <main
          id="page"
          tabIndex={-1}
          className="mx-auto max-w-7xl px-4 pt-2 pb-28 outline-none md:px-10 md:pt-8 md:pb-12"
        >
          {/* Every page comes in anew; the tabs of one page don't. */}
          <div key={page} className="page-enter">
            {mayOpen(pathname, server.administrator, session.botOwner) ? <Outlet /> : <Refused />}
          </div>
        </main>
      </div>
      <PhoneBar />
      <PersonCards />
      {searched && (
        <Suspense>
          <SearchDialog open={searching} onOpenChange={setSearching} />
        </Suspense>
      )}
    </div>
  );
}
