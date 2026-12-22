import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { serverQueries } from '@/api/queries';
import { renew } from './renew';

/** Which parts of the page a live message from the bot makes old. */
const topics: Record<string, string[][]> = {
  polls: [['groups'], ['home', 'needs'], ['navigation'], ['plan', 'votes']],
  events: [
    ['groups'],
    ['home', 'needs'],
    ['home', 'next'],
    ['home', 'groups'],
    ['navigation'],
    ['plan', 'events'],
    ['plan', 'event'],
    ['plan', 'hours'],
  ],
  availability: [['groups'], ['home', 'free'], ['plan', 'hours']],
  clips: [
    ['home', 'clips'],
    ['clips', 'list'],
  ],
  coins: [['coins'], ['esports'], ['home', 'yours'], ['navigation']],
  looks: [['people'], ['looks'], ['coins'], ['home', 'yours'], ['navigation']],
  soundpad: [['home', 'soundpad'], ['soundpad']],
  voice: [['home', 'voice'], ['home', 'soundpad'], ['soundpad'], ['members', 'all'], ['home', 'groups']],
  newcomers: [['navigation'], ['membership']],
};

/** Keeps the page current through the bot's event stream; the browser reconnects by itself. */
export function useLive(serverId: string) {
  const cache = useQueryClient();
  useEffect(() => {
    // Test runs have no EventSource.
    if (typeof EventSource === 'undefined') return;
    const { key } = serverQueries(serverId);
    const refresh = (parts: string[][]) => {
      for (const part of parts) void renew(cache, [...key, ...part]);
    };
    const source = new EventSource(`/live/${serverId}`);
    let version: string | undefined;
    source.addEventListener('hello', (event) => {
      // A new version of the bot: load the page again when the person isn't looking at it.
      if (version && version !== event.data)
        document.addEventListener('visibilitychange', () => document.hidden && location.reload(), { once: true });
      version = event.data;
    });
    source.addEventListener('notify', () =>
      refresh([['notices'], ['navigation'], ['home', 'needs'], ['groups'], ['coins']]),
    );
    source.addEventListener('refresh', (event) => refresh(topics[event.data] ?? []));
    return () => source.close();
  }, [cache, serverId]);
}
