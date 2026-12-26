import { expect, test } from 'vitest';
import type { HomeNeeds, HomeVote } from '@/api/generated';
import { listNeeds, withVote } from './needs';

const vote: HomeVote = {
  pollId: 'p',
  groupId: null,
  groupName: null,
  question: 'Which film?',
  multiple: false,
  closesAt: '2026-12-22T18:00:00Z',
  voters: 3,
  audience: null,
  inDiscord: false,
  purpose: 'choice',
  options: [
    { position: 0, label: 'Dune', votes: 2, imageUrl: null },
    { position: 1, label: 'Alien', votes: 1, imageUrl: null },
  ],
  mine: [],
};
const needs = {
  invitations: [{ eventId: 'e', date: '2026-12-22', start: '2026-12-22T19:00:00Z' }],
  votes: [vote],
  joinRequests: [{ groupId: 'g', userId: '1' }],
} as unknown as HomeNeeds;

test('what closes first comes first and join requests come last', () => {
  expect(listNeeds(needs).map((need) => need.key)).toEqual(['vote-p', 'event-e', 'join-g-1']);
});

test('my vote is counted once, also when I change it', () => {
  const first = withVote(vote, [1]);
  expect([first.voters, ...first.options.map((option) => option.votes)]).toEqual([4, 2, 2]);
  const changed = withVote(first, [0]);
  expect([changed.voters, ...changed.options.map((option) => option.votes)]).toEqual([4, 3, 1]);
});
