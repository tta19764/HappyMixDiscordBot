import type { PlanVote } from '@/api/generated';

/** The options chosen after a click: a second click takes the vote back. */
export const nextChoice = (vote: PlanVote, position: number) =>
  vote.mine.includes(position)
    ? vote.mine.filter((item) => item !== position)
    : vote.multiple
      ? [...vote.mine, position]
      : [position];

/** The vote with my choice counted, extra votes included. */
export function withChoice(vote: PlanVote, positions: number[], me: string): PlanVote {
  const weight = 1 + vote.extra;
  return {
    ...vote,
    voters: vote.voters + Number(positions.length > 0) - Number(vote.mine.length > 0),
    mine: positions,
    options: vote.options.map((option) => {
      const now = positions.includes(option.position);
      const before = vote.mine.includes(option.position);
      const voters = option.voters.filter((id) => id !== me);
      return {
        ...option,
        votes: option.votes + (Number(now) - Number(before)) * weight,
        voters: now ? [...voters, me] : voters,
      };
    }),
  };
}

export function winners(vote: PlanVote) {
  const most = Math.max(0, ...vote.options.map((option) => option.votes));
  return most === 0 ? [] : vote.options.filter((option) => option.votes === most);
}
