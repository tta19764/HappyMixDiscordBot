import { useQueryClient } from '@tanstack/react-query';
import { fetch } from 'expo/fetch';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { topics } from '@/lib/topics';
import { headers } from './api';
import { serverQueries } from './queries';

export interface LiveEvent {
  event: string;
  data: string;
}

/** Splits a stream of server-sent events; what isn't complete yet waits for the next piece. */
export function createReader(onEvent: (event: LiveEvent) => void) {
  let rest = '';
  return (piece: string) => {
    rest += piece;
    const blocks = rest.split('\n\n');
    rest = blocks.pop() ?? '';
    for (const block of blocks) {
      const fields = new Map(
        block.split('\n').map((line) => {
          const colon = line.indexOf(':');
          return [line.slice(0, colon), line.slice(colon + 1).trimStart()] as const;
        }),
      );
      const event = fields.get('event');
      if (event) onEvent({ event, data: fields.get('data') ?? '' });
    }
  };
}

/** Keeps the screens current through the bot's event stream, while the app is in front. */
export function useLive(site: string, serverId: string) {
  const cache = useQueryClient();
  useEffect(() => {
    const { key } = serverQueries(serverId);
    let stop: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waiting = new Map<string, string[]>();
    // While a change of one's own is on its way the screen already shows it, and an older answer would undo that.
    const load = () => {
      if (cache.isMutating() > 0) {
        timer = setTimeout(load, 150);
        return;
      }
      timer = undefined;
      const parts = [...waiting.values()];
      waiting.clear();
      for (const part of parts) void cache.invalidateQueries({ queryKey: [...key, ...part] });
    };
    const refresh = (parts: string[][]) => {
      for (const part of parts) waiting.set(part.join(), part);
      timer ??= setTimeout(load, 30);
    };
    const handle = ({ event, data }: LiveEvent) => {
      // Whatever was told while there was no connection is missing here.
      if (event === 'hello') refresh([[]]);
      else if (event === 'notify') refresh([['notices'], ['navigation'], ['home', 'needs'], ['groups'], ['coins']]);
      else if (event === 'refresh') refresh(topics[data] ?? []);
    };
    const listen = async () => {
      if (stop) return;
      const mine = new AbortController();
      stop = mine;
      try {
        const response = await fetch(`${site}/live/${serverId}`, {
          headers: headers(),
          signal: mine.signal,
          credentials: 'omit',
        });
        const reader = response.ok ? response.body?.getReader() : undefined;
        const decoder = new TextDecoder();
        const read = createReader(handle);
        while (reader) {
          const { done, value } = await reader.read();
          if (done) break;
          read(decoder.decode(value, { stream: true }));
        }
      } catch {
        // No network, or closed below.
      }
      if (mine.signal.aborted) return;
      stop = undefined;
      retry = setTimeout(listen, 5000);
    };
    const close = () => {
      clearTimeout(retry);
      stop?.abort();
      stop = undefined;
    };
    const watch = AppState.addEventListener('change', (state) => {
      if (state === 'active') void listen();
      else if (state === 'background') close();
    });
    void listen();
    return () => {
      watch.remove();
      clearTimeout(timer);
      close();
    };
  }, [cache, site, serverId]);
}
