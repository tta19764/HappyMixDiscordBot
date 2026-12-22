import type { MemberChoices } from '@/api/generated';

export const memberFilters = ['all', 'playing', 'problem', 'off'] as const;

/** What the member turned off. The sources don't matter when nothing is shown anyway. */
export const off = ({ showsPlay, usesSteam, usesDiscord, sharesStats }: MemberChoices) => [
  ...(showsPlay ? [] : (['play'] as const)),
  ...(showsPlay && !usesSteam ? (['steam'] as const) : []),
  ...(showsPlay && !usesDiscord ? (['discord'] as const) : []),
  ...(sharesStats ? [] : (['stats'] as const)),
];

export function shows(member: MemberChoices, filter: (typeof memberFilters)[number]) {
  switch (filter) {
    case 'playing':
      return !!member.recorded || !!member.problem;
    case 'problem':
      return !!member.problem;
    case 'off':
      return off(member).length > 0;
    default:
      return true;
  }
}
