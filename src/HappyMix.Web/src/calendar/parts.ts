import type { CelebrationCard, CelebrationKind } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { Tone } from '@/components/ui';
import type { TextKey } from '@/lib/textKey';
import type { T } from '@/lib/useText';

export {
  addMonths,
  calendarParts,
  dotsOf,
  type Entry,
  entriesIn,
  entriesOn,
  foldReleases,
  pickedDate,
  weeksOf,
} from './days';

/** HappyMix's own celebrations have texts; added ones have what was typed. */
export const nameOf = (t: T, { id, name }: CelebrationCard) => name ?? t(`Day_${id}` as TextKey);
export const aboutOf = (t: T, { id, name, about }: CelebrationCard) =>
  name === null ? t(`DayAbout_${id}` as TextKey) : about;

export const kindTexts: Record<CelebrationKind, TextKey> = {
  ukrainian: 'Calendar_KindUkrainian',
  international: 'Calendar_KindInternational',
  own: 'Calendar_KindOwn',
};

export const kindTones: Record<CelebrationKind, Tone> = { ukrainian: 'warn', international: 'info', own: 'good' };

export const kindIcons: Record<CelebrationKind, IconName> = {
  ukrainian: 'flag',
  international: 'globe',
  own: 'star',
};
