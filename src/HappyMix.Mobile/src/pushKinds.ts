import type { PushChoices, PushKind } from '@/api/generated';
import type { TextKey } from './text';

/** What people choose between, in the order it is shown. The bot sorts the notices into them (PushChoices.KindOf). */
export const pushKinds: { kind: PushKind; label: TextKey; hint?: TextKey }[] = [
  { kind: 'events', label: 'Events' },
  { kind: 'votes', label: 'Mobile_PushVotes' },
  { kind: 'groups', label: 'Area_Groups', hint: 'Mobile_PushGroupsHint' },
  { kind: 'coins', label: 'Mobile_PushCoins' },
  { kind: 'clips', label: 'Clips_Title' },
  { kind: 'birthdays', label: 'Ppl_Birthdays' },
  { kind: 'matches', label: 'Mobile_PushMatches', hint: 'Mobile_PushMatchesHint' },
  { kind: 'parcels', label: 'Parcels_Title', hint: 'Mobile_PushParcelsHint' },
  { kind: 'admin', label: 'Area_Admin' },
  { kind: 'other', label: 'Mobile_PushOther' },
];

export const withKind = (choices: PushChoices, kind: PushKind, on: boolean): PushChoices => ({
  ...choices,
  kinds: on ? [...new Set([...choices.kinds, kind])] : choices.kinds.filter((item) => item !== kind),
});
