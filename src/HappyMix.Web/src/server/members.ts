import type { ServerMember } from '@/api/generated';

export const memberViews = ['all', 'regulars', 'online', 'playing', 'voice'] as const;
export type MemberView = (typeof memberViews)[number];

export const fits = (member: ServerMember, view: MemberView) => {
  switch (view) {
    case 'regulars':
      return member.tier === 'regular';
    case 'online':
      return member.presence !== 'offline';
    case 'playing':
      return !!member.game;
    case 'voice':
      return !!member.voice?.room;
    default:
      return true;
  }
};

/** A view that nobody is in is only offered while it's open. */
export const offered = (members: ServerMember[], reads: boolean, open: MemberView) =>
  memberViews
    .filter((view) => view !== 'online' || reads)
    .map((view) => ({ view, count: members.filter((member) => fits(member, view)).length }))
    .filter(({ view, count }) => count > 0 || view === open || view === 'all');
