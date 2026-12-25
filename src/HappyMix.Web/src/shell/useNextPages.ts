import { useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { usualBar } from './bar';
import { areasFor, homeHref } from './nav';
import { useServer } from './ServerContext';

/** Brings the files of the other pages one by one while nothing else is going on, so opening one is instant. */
export function useNextPages() {
  const router = useRouter();
  const { server, session } = useServer();
  const { administrator, id } = server;
  const { botOwner } = session;
  useEffect(() => {
    const { connection } = navigator as { connection?: { saveData?: boolean } };
    if (connection?.saveData) return;
    const first = usualBar.map((key) => `${homeHref(id)}/${key}`);
    const all = areasFor(id, administrator, botOwner).flatMap((area) => area.pages.map((page) => page.href));
    const waiting = [...new Set([...first, ...all])];
    let stopped = false;
    const next = async () => {
      const href = waiting.shift();
      if (stopped || !href) return;
      const { pathname } = new URL(href, location.origin);
      const [matchedRoutes] = router.getMatchedRoutes(pathname.replace(/^\/app/, ''));
      for (const route of matchedRoutes)
        await (route.options.component as { preload?: () => Promise<void> } | undefined)?.preload?.().catch(() => {});
      soon();
    };
    // Safari has no requestIdleCallback.
    const soon = () => (globalThis.requestIdleCallback ?? ((run) => setTimeout(run, 200)))(() => void next());
    const timer = setTimeout(soon, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [router, id, administrator, botOwner]);
}
