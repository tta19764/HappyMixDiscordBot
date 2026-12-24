import type { LeaderboardKind } from '@/api/generated';
import type { IconName } from '@/components/icons';

export const boardIcons: Record<LeaderboardKind, IconName> = {
  voice: 'voice',
  messages: 'news',
  games: 'games',
  dotaWinrate: 'trophy',
};

export const titleKeys: Record<LeaderboardKind, 'Voice' | 'Messages' | 'Games' | 'DotaWinrate'> = {
  voice: 'Voice',
  messages: 'Messages',
  games: 'Games',
  dotaWinrate: 'DotaWinrate',
};
