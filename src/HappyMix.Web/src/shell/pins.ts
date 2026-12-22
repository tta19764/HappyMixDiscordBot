import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { PinnedPage } from '@/api/generated';
import { savePins } from '@/api/generated';
import { useText } from '@/lib/useText';
import { useServer } from './ServerContext';

/** The pages the member keeps in the menu. Changes show at once and go back when saving fails. */
export function usePins() {
  const t = useText();
  const { server, queries } = useServer();
  const cache = useQueryClient();
  const { data } = useQuery(queries.pins);
  const pins = data ?? [];
  const { queryKey } = queries.pins;
  const { mutate } = useMutation({
    mutationFn: (body: PinnedPage[]) => savePins({ path: { guildId: server.id }, body, throwOnError: true }),
    onMutate: (next) => {
      const before = cache.getQueryData(queryKey);
      cache.setQueryData(queryKey, next);
      return before;
    },
    onError: (error, _, before) => {
      cache.setQueryData(queryKey, before);
      toast.error(error.message || t('Error_Save'));
    },
  });
  const isPinned = (path: string) => pins.some((pin) => pin.path === path);
  return {
    pins,
    isPinned,
    toggle: (pin: PinnedPage) => {
      // Saving replaces the whole list, so not before it is here.
      if (data) mutate(isPinned(pin.path) ? data.filter((item) => item.path !== pin.path) : [...data, pin]);
    },
  };
}
