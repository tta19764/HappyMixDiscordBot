import type { LeaderboardKind } from '@/api/generated';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';

/** Points as people read them: hours, messages, or a share of matches won. */
export function useScore() {
  const t = useText();
  const { format } = useServer();
  return (kind: LeaderboardKind, score: number, matches = 0) =>
    kind === 'messages'
      ? format.number(score)
      : kind === 'dotaWinrate'
        ? matches > 0
          ? t('Prof_Winrate', format.percent(score), matches)
          : format.percent(score)
        : format.seconds(score);
}

/** The names of boards in old addresses. */
export const boards = { voice: 'voice', messages: 'messages', games: 'games', dota: 'dotaWinrate' } as const;
export type Board = keyof typeof boards;
export const boardOf = (kind: LeaderboardKind) => (kind === 'dotaWinrate' ? 'dota' : kind);
