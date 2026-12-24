import { useQuery } from '@tanstack/react-query';
import { type PinnedPage, savePins } from '@/api/generated';
import { newAddress } from '@/lib/address';
import { useChange } from './changes';
import { useServer } from './server';

/** The pages the member keeps in the menu, the same ones as on the site. */
export function usePins() {
  const { server, queries } = useServer();
  const { data } = useQuery(queries.pins);
  // A page pinned before it moved is still the same page.
  const pins = (data ?? []).map((pin) => ({ ...pin, path: newAddress(pin.path) }));
  const save = useChange<PinnedPage[]>({
    send: (body) => savePins({ path: { guildId: server.id }, body, throwOnError: true }),
    show: (next, set) => set(queries.pins, () => next),
    parts: [['pins']],
  });
  const isPinned = (path: string) => pins.some((pin) => pin.path === newAddress(path));
  return {
    pins,
    isPinned,
    toggle: ({ path, label }: PinnedPage) => {
      // Saving replaces the whole list, so not before it is here.
      if (!data || save.isPending) return;
      const address = newAddress(path);
      save.mutate(
        isPinned(address) ? pins.filter((item) => item.path !== address) : [...pins, { path: address, label }],
      );
    },
  };
}
