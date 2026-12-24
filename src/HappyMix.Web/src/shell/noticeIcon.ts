import type { IconName } from '@/components/icons';

const icons: [prefix: string, icon: IconName][] = [
  ['Newcomer', 'newcomer'],
  ['Event', 'events'],
  ['Group', 'groups'],
  ['Poll', 'votes'],
  ['Clip', 'clips'],
  ['BirthdayToday', 'cake'],
  ['TitleWon', 'trophy'],
  ['MatchStarted', 'shield'],
  ['PostFailed', 'logs'],
];
export const noticeIcon = (kind: string) => icons.find(([prefix]) => kind.startsWith(prefix))?.[1] ?? 'bell';
