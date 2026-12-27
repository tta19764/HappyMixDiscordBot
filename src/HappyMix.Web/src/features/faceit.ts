import type { FaceitPlayer, TeamMap } from '@/api/generated';
import type { Text, TextKey } from '@/lib/textKey';

/** Someone joins or leaves the team; a full team stays as it is. */
export const withPlayer = (team: string[], id: string, size: number) =>
  team.includes(id) ? team.filter((other) => other !== id) : team.length < size ? [...team, id] : team;

/** A change with its sign: "+25", "−12" or "0". */
export const signed = (value: number, number: (value: number) => string) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${number(Math.abs(value))}`;

/** Someone's Elo. Without one: no rank yet, or for a season that is over, how much they played. */
export const standing = (
  t: Text & { count: (key: TextKey, count: number) => string },
  { elo, matches }: Pick<FaceitPlayer, 'elo' | 'matches'>,
  number: (value: number) => string,
  over: boolean,
) => (elo !== null ? t('Yours_Elo', number(elo)) : over ? t.count('Stat_Games', matches) : t('Fc_NoRank'));

export type EloOrder = 'elo' | 'week';

/** The highest Elo first, or who climbed most in a week; people without a week yet come last. */
export const inOrder = (players: FaceitPlayer[], order: EloOrder) =>
  order === 'elo'
    ? players
    : players.toSorted(
        (one, other) => (other.week ?? Number.NEGATIVE_INFINITY) - (one.week ?? Number.NEGATIVE_INFINITY) || 0,
      );

export type MapMark = 'pick' | 'ban' | undefined;

/** The first maps are to pick and as many last ones to ban. */
export const markOf = (index: number, count: number, marked: number): MapMark =>
  index < marked ? 'pick' : index >= count - marked ? 'ban' : undefined;

export interface MapDuel {
  id: string;
  name: string;
  ours: number;
  theirs: number;
  /** Percent points our team is better by, from the numbers as they are shown. */
  edge: number;
}

/** The maps of a match, the best for us against them first, and how many of them to pick and to ban. */
export function duels(ours: TeamMap[], theirs: TeamMap[]): { maps: MapDuel[]; marked: number } {
  const maps = ours
    .flatMap(({ id, name, rating }) => {
      const other = theirs.find((map) => map.id === id);
      return other
        ? { id, name, ours: rating, theirs: other.rating, edge: Math.round(rating) - Math.round(other.rating) }
        : [];
    })
    .toSorted((one, other) => other.ours - other.theirs - (one.ours - one.theirs));
  const spread = (maps[0]?.edge ?? 0) - (maps.at(-1)?.edge ?? 0);
  return { maps, marked: maps.length >= 4 && spread >= 1 ? 2 : 0 };
}

const statuses: Record<string, TextKey> = {
  VOTING: 'Fc_Status_voting',
  CONFIGURING: 'Fc_Status_ready',
  READY: 'Fc_Status_ready',
  ONGOING: 'Fc_Status_ongoing',
  FINISHED: 'Fc_Status_finished',
  CANCELLED: 'Fc_Status_cancelled',
  ABORTED: 'Fc_Status_cancelled',
};

/** Where a match is, for the words FACEIT uses that are known. */
export const roomStatus = (status: string): TextKey | undefined => statuses[status];

/** The points of a small line over days, in a box of 100 by 100. */
export function sparkline(values: number[]) {
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  return values
    .map(
      (value, index) =>
        `${(index / Math.max(1, values.length - 1)) * 100},${range ? 100 - ((value - low) / range) * 100 : 50}`,
    )
    .join(' ');
}
