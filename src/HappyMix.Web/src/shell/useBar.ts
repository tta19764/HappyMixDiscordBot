import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { saveBar } from '@/api/generated';
import { useText } from '@/lib/useText';
import { barPages, chosenPages } from './bar';
import { areasFor } from './nav';
import { useServer } from './ServerContext';

/** The bar at the bottom of a phone. Changes show at once and go back when saving fails. */
export function useBar() {
  const t = useText();
  const { server, session, queries } = useServer();
  const cache = useQueryClient();
  const { data, isPending } = useQuery(queries.bar);
  const { queryKey } = queries.bar;
  const { mutate } = useMutation({
    // One after another, so the last choice is the one that stays.
    scope: { id: 'bar' },
    mutationFn: (body: string[]) => saveBar({ path: { guildId: server.id }, body, throwOnError: true }),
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
  const areas = areasFor(server.id, server.administrator, session.botOwner);
  const all = barPages(server.id, areas);
  return { areas, all, ready: !isPending, pages: chosenPages(data ?? [], all), save: mutate };
}
