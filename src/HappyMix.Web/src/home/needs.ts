import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { HomeInvitation, HomeJoinRequest, HomeNeeds, HomeVote } from '@/api/generated';
import { answerEvent, answerJoinRequest, answerVote } from '@/api/generated';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';

export type Need =
  | { kind: 'event'; key: string; item: HomeInvitation }
  | { kind: 'vote'; key: string; item: HomeVote }
  | { kind: 'join'; key: string; item: HomeJoinRequest };

/** Everything waiting for an answer, most urgent first: by when it starts or closes; join requests last. */
export function listNeeds(needs: HomeNeeds): Need[] {
  const timed = [
    ...needs.invitations.map((item) => ({
      kind: 'event' as const,
      key: `event-${item.eventId}`,
      item,
      at: item.start,
    })),
    ...needs.votes.map((item) => ({ kind: 'vote' as const, key: `vote-${item.pollId}`, item, at: item.closesAt })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return [
    ...timed.map(({ at: _, ...need }) => need as Need),
    ...needs.joinRequests.map((item) => ({ kind: 'join' as const, key: `join-${item.groupId}-${item.userId}`, item })),
  ];
}

const without = (needs: HomeNeeds, gone: Need): HomeNeeds => ({
  invitations: needs.invitations.filter(
    (item) => item !== gone.item && !(gone.kind === 'event' && item.eventId === gone.item.eventId),
  ),
  votes: needs.votes.filter((item) => !(gone.kind === 'vote' && item.pollId === gone.item.pollId)),
  joinRequests: needs.joinRequests.filter(
    (item) => !(gone.kind === 'join' && item.groupId === gone.item.groupId && item.userId === gone.item.userId),
  ),
});

/** The card with my vote counted, to show the result for a moment before it goes away. */
export const withVote = (vote: HomeVote, positions: number[]): HomeVote => ({
  ...vote,
  voters: vote.voters + (vote.mine.length === 0 && positions.length > 0 ? 1 : 0),
  options: vote.options.map((option) => ({
    ...option,
    votes: option.votes + Number(positions.includes(option.position)) - Number(vote.mine.includes(option.position)),
  })),
  mine: positions,
});

type Answer = { need: Need; yes?: boolean; positions?: number[] };
export const voteResultTime = 1100;

/** Sends an answer. The page changes at once and goes back, with the reason, when the server refuses. */
export function useAnswer() {
  const t = useText();
  const cache = useQueryClient();
  const { server, queries, person } = useServer();
  const { queryKey } = queries.needs;
  const path = { guildId: server.id };
  const refresh = () => {
    for (const query of [queries.needs, queries.navigation, queries.next, queries.groups])
      void cache.invalidateQueries({ queryKey: query.queryKey });
  };
  const remove = (need: Need) => cache.setQueryData(queryKey, (needs) => needs && without(needs, need));

  return useMutation({
    mutationFn: async ({ need, yes = false, positions = [] }: Answer) => {
      if (need.kind === 'event')
        await answerEvent({
          path: { ...path, eventId: need.item.eventId, date: need.item.date },
          body: { going: yes },
          throwOnError: true,
        });
      else if (need.kind === 'vote')
        await answerVote({ path: { ...path, pollId: need.item.pollId }, body: { positions }, throwOnError: true });
      else
        await answerJoinRequest({
          path: { ...path, groupId: need.item.groupId, memberId: need.item.userId },
          body: { approve: yes },
          throwOnError: true,
        });
    },
    onMutate: async ({ need, positions = [] }) => {
      await cache.cancelQueries({ queryKey });
      const before = cache.getQueryData(queryKey);
      if (need.kind === 'vote')
        cache.setQueryData(
          queryKey,
          (needs) =>
            needs && {
              ...needs,
              votes: needs.votes.map((vote) => (vote.pollId === need.item.pollId ? withVote(vote, positions) : vote)),
            },
        );
      else remove(need);
      return before;
    },
    onError: (error, _, before) => {
      cache.setQueryData(queryKey, before);
      toast.error(error.message || t('Error_Save'));
      refresh();
    },
    onSuccess: (_, { need, yes }) => {
      if (need.kind === 'vote') {
        // The bars grow first, then the card goes.
        setTimeout(() => {
          remove(need);
          refresh();
        }, voteResultTime);
        toast.success(t('Needs_DoneVote'), {
          action: {
            label: t('Undo'),
            onClick: () =>
              void answerVote({
                path: { ...path, pollId: need.item.pollId },
                body: { positions: [] },
                throwOnError: true,
              })
                .catch((error: Error) => toast.error(error.message || t('Error_Save')))
                .finally(refresh),
          },
        });
        return;
      }
      if (need.kind === 'event') toast.success(t(yes ? 'Needs_DoneGoing' : 'Needs_DoneCant'));
      else toast.success(yes ? t('Needs_DoneAccept', person(need.item.userId).name) : t('Needs_DoneDecline'));
      refresh();
    },
  });
}
