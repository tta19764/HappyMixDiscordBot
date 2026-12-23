import type { HomeInvitation, HomeJoinRequest, HomeNeeds, HomeVote } from '@/api/generated';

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
