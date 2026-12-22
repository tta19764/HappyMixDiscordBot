import { expect, test } from 'vitest';
import type { PlanVote } from '@/api/generated';
import { nextChoice, winners, withChoice } from './votes';

const option = (position: number, votes: number, voters: string[] = []) => ({
  position,
  label: `${position}`,
  url: null,
  imageUrl: null,
  votes,
  voters,
});
const vote: PlanVote = {
  pollId: 'p',
  groupId: null,
  groupName: null,
  creatorId: '2',
  purpose: 'choice',
  question: '?',
  multiple: false,
  coinVotes: true,
  closesAt: '',
  endedAt: null,
  voters: 2,
  audience: null,
  inDiscord: false,
  discordUrl: null,
  canVote: true,
  canEnd: false,
  extra: 2,
  options: [option(0, 4, ['1', '2']), option(1, 0)],
  mine: [0],
};

test('a click moves the vote with its extra votes, and a second click takes it back', () => {
  const moved = withChoice(vote, nextChoice(vote, 1), '1');
  expect(moved.options.map((item) => item.votes)).toEqual([1, 3]);
  expect(moved.options.map((item) => item.voters)).toEqual([['2'], ['1']]);
  expect([moved.voters, moved.mine]).toEqual([2, [1]]);
  const none = withChoice(moved, nextChoice(moved, 1), '1');
  expect([none.voters, none.mine, none.options[1]?.votes]).toEqual([1, [], 0]);
});

test('several options add up', () => {
  expect(nextChoice({ ...vote, multiple: true }, 1)).toEqual([0, 1]);
});

test('winners', () => {
  expect(winners(vote).map((item) => item.position)).toEqual([0]);
  expect(winners({ ...vote, options: [option(0, 0)] })).toEqual([]);
});
