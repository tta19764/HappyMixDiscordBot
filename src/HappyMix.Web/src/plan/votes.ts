import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { answerVote, type PlanVote, type PlanVotes } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';
import { type T, useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { withChoice } from './choice';

export { nextChoice, winners, withChoice } from './choice';

/** Answers of "will you buy" and "will you play" votes are the same for everyone, so each reads them in their language. */
export const optionLabel = (t: T, vote: Pick<PlanVote, 'purpose'>, option: { position: number; label: string }) =>
  vote.purpose === 'buy' && option.position < 4
    ? t(`Buy_Option_${option.position}` as TextKey)
    : vote.purpose === 'play' && option.position < 3
      ? t(`Play_Option_${option.position}` as TextKey)
      : option.label;

interface Choice {
  vote: PlanVote;
  positions: number[];
  /** Set when Undo brings an earlier choice back. */
  back?: boolean;
}

/** Votes at once; goes back when the server refuses. Clicks on one vote are sent one after another. */
export function useVote() {
  const t = useText();
  const cache = useQueryClient();
  const { server, session, queries } = useServer();
  const { queryKey } = queries.votes;
  const { mutate } = useMutation({
    scope: { id: 'vote' },
    mutationKey: ['vote'],
    mutationFn: ({ vote, positions }: Choice) =>
      answerVote({
        path: { guildId: server.id, pollId: vote.pollId },
        body: { positions },
        throwOnError: true,
      }),
    onMutate: async ({ vote, positions }) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(
        queryKey,
        (old: PlanVotes | undefined) =>
          old && {
            ...old,
            open: old.open.map((item) =>
              item.pollId === vote.pollId ? withChoice(item, positions, session.userId) : item,
            ),
          },
      );
    },
    onError: (error) => toast.error(error.message || t('Error_Save')),
    onSuccess: (_, { vote, positions, back }) => {
      if (back) return;
      const added = vote.options.find(
        (option) => positions.includes(option.position) && !vote.mine.includes(option.position),
      );
      toast.success(added ? t('Vote_Done', optionLabel(t, vote, added)) : t('Vote_TakenBack'), {
        id: `vote-${vote.pollId}`,
        action: {
          label: t('Undo'),
          onClick: () => mutate({ vote, positions: vote.mine, back: true }),
        },
      });
    },
    onSettled: () => {
      // A list fetched between two clicks would show the first one only.
      if (cache.isMutating({ mutationKey: ['vote'] }) > 1) return;
      for (const part of [['plan', 'votes'], ['home', 'needs'], ['navigation']])
        void cache.invalidateQueries({ queryKey: [...queries.key, ...part] });
    },
  });
  return mutate;
}
