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
  groups: [['groups'], ['home', 'groups'], ['home', 'needs'], ['plan', 'groups'], ['cards'], ['navigation']],
  playing: [['groups'], ['home', 'voice'], ['members', 'all'], ['cards'], ['my-games', 'play']],
  statuses: [['members', 'all'], ['cards']],
  people: [['people'], ['members'], ['cards'], ['profiles'], ['leaderboard'], ['membership'], ['account-links']],
  roles: [['roles'], ['cards'], ['members'], ['settings']],
  calendar: [['calendar']],
  news: [['news']],
  coins: [['coins'], ['esports'], ['soundpad'], ['home', 'yours'], ['navigation']],
  backgrounds: [['backgrounds'], ['cards']],
  looks: [['people'], ['looks'], ['coins'], ['home', 'yours'], ['navigation']],
  soundpad: [['home', 'soundpad'], ['soundpad']],
  voice: [['home', 'voice'], ['home', 'soundpad'], ['soundpad'], ['members', 'all'], ['cards'], ['home', 'groups']],
  newcomers: [['navigation'], ['membership']],
};

/** Keeps the page current through the bot's event stream; the browser reconnects by itself. */
export function useLive(serverId: string) {
  const cache = useQueryClient();
  useEffect(() => {
    // Test runs have no EventSource.
    if (typeof EventSource === 'undefined') return;
    const { key } = serverQueries(serverId);
    const waiting = new Map<string, string[]>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // While a change of one's own is on its way the page already shows it, and an answer from before it would undo that.
    const load = () => {
      if (cache.isMutating() > 0) {
        timer = setTimeout(load, 150);
        return;
      }
      timer = undefined;
      const parts = [...waiting.values()];
      waiting.clear();
      for (const part of parts) void renew(cache, [...key, ...part]);
    };
    const refresh = (parts: string[][]) => {
      for (const part of parts) waiting.set(part.join(), part);
      timer ??= setTimeout(load, 30);
    };
    const source = new EventSource(`/live/${serverId}`);
    let version: string | undefined;
    source.addEventListener('hello', (event) => {
      // A new version of the bot: load the page again when the person isn't looking at it.
      if (version && version !== event.data)
        document.addEventListener('visibilitychange', () => document.hidden && location.reload(), { once: true });
      // Connected again, after sleep or without a network: whatever was told meanwhile is missing here.
      else if (version) refresh([[]]);
      version = event.data;
    });
    source.addEventListener('notify', () =>
      refresh([['notices'], ['navigation'], ['home', 'needs'], ['groups'], ['coins']]),
    );
    source.addEventListener('refresh', (event) => refresh(topics[event.data] ?? []));
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [cache, serverId]);
}
