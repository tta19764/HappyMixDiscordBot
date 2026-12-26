import type { FoundPlace, PlaceCard, PlaceKind, VisitCard, VisitInput } from '@/api/generated';
import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';
import { metres, type Point } from './map';

export const placeParts = [['places']];

export type PlaceGroup = 'food' | 'drinks' | 'fun' | 'culture' | 'nature' | 'travel' | 'shopping' | 'other';
/** The types by group; the first of each is the general one. */
export const placeGroups: { group: PlaceGroup; kinds: PlaceKind[] }[] = [
  {
    group: 'food',
    kinds: ['restaurant', 'cafe', 'steakhouse', 'pizza', 'burger', 'sushi', 'fastFood', 'bakery'],
  },
  { group: 'drinks', kinds: ['bar', 'pub', 'beer', 'cocktail', 'wine', 'hookah', 'nightClub'] },
  {
    group: 'fun',
    kinds: ['fun', 'cinema', 'bowling', 'karaoke', 'gameClub', 'questRoom', 'amusement', 'sport'],
  },
  { group: 'culture', kinds: ['culture', 'museum', 'theatre', 'concert'] },
  { group: 'nature', kinds: ['nature', 'park', 'beach', 'viewpoint', 'camping'] },
  { group: 'travel', kinds: ['city', 'landmark', 'stay', 'hotel', 'apartment'] },
  { group: 'shopping', kinds: ['shop', 'mall', 'market'] },
  { group: 'other', kinds: ['other'] },
];
const groupIcons: Record<PlaceGroup, IconName> = {
  food: 'meal',
  drinks: 'drink',
  fun: 'ticket',
  culture: 'museum',
  nature: 'tree',
  travel: 'suitcase',
  shopping: 'bag',
  other: 'map',
};
/** The icon of the group that a type is in. */
export const kindIcon = (kind: PlaceKind) =>
  groupIcons[placeGroups.find(({ kinds }) => kinds.includes(kind))?.group ?? 'other'];
export const kindText = (kind: PlaceKind) => `Places_Kind_${kind}` as TextKey;
export const groupText = (group: PlaceGroup) => `Places_Group_${group}` as TextKey;
/** Only the groups and types that some place has, for the filter. */
export const usedGroups = (places: PlaceCard[]) => {
  const used = new Set(places.map(({ kind }) => kind));
  return placeGroups
    .map(({ group, kinds }) => ({ group, kinds: kinds.filter((kind) => used.has(kind)) }))
    .filter(({ kinds }) => kinds.length > 0);
};

export const prices = [1, 2, 3, 4] as const;
/** "$$", as Google Maps shows it. */
export const priceSigns = (price: number) => '$'.repeat(price);

export const mostName = 80;
export const mostReview = 1000;
export const mostWith = 20;

/** "★★★★☆" */
export const starsText = (stars: number) => '★'.repeat(Math.round(stars)) + '☆'.repeat(5 - Math.round(stars));

/** 4.5 has a digit after the point, 4 has none. */
export const digitsOf = (stars: number) => (Number.isInteger(stars) ? 0 : 1);

export interface PlaceChoice {
  text: string;
  /** One type, or every type of a group. */
  kind: PlaceKind | `all-${PlaceGroup}` | '';
  price: '' | `${(typeof prices)[number]}`;
  /** Someone who was there, by their own visit or someone else's. */
  who: string;
}
export const everyPlace: PlaceChoice = { text: '', kind: '', price: '', who: '' };

const kindFits = (wanted: PlaceChoice['kind'], kind: PlaceKind) =>
  !wanted ||
  wanted === kind ||
  placeGroups.some(({ group, kinds }) => wanted === `all-${group}` && kinds.includes(kind));

/** The places that fit, the last visited first. */
export function placesFor(places: PlaceCard[], { text, kind, price, who }: PlaceChoice) {
  const search = text.trim().toLocaleLowerCase();
  const last = ({ visits }: PlaceCard) => visits[0]?.day ?? '';
  return places
    .filter(
      (place) =>
        place.name.toLocaleLowerCase().includes(search) &&
        kindFits(kind, place.kind) &&
        (!price || place.price === Number(price)) &&
        (!who || place.visits.some((visit) => visit.userId === who || visit.with.includes(who))),
    )
    .sort((a, b) => last(b).localeCompare(last(a)));
}

/** A place someone may be about to add twice. */
export const alreadyThere = (places: PlaceCard[], point: Point) =>
  places
    .map((place) => ({ place, away: metres(place, point) }))
    .filter(({ away }) => away < 40)
    .sort((a, b) => a.away - b.away)[0]?.place;

/** A short name for something that was found: its own, or the start of its address, where a house number needs its street. */
export function nameFound({ name, address }: FoundPlace) {
  const [first = '', street] = (address ?? '').split(',').map((part) => part.trim());
  return (name ?? (street && /^\d/.test(first) ? `${street}, ${first}` : first)).trim().slice(0, mostName);
}

export const newVisit = (today: string): VisitInput => ({ day: today, stars: 0, text: '', with: [] });
export const visitOf = ({ day, stars, text, with: members }: VisitCard): VisitInput => ({
  day,
  stars,
  text: text ?? '',
  with: members,
});
export const goodVisit = ({ day, stars }: VisitInput) => stars > 0 && Boolean(day);
export const sentVisit = (visit: VisitInput): VisitInput => ({ ...visit, text: visit.text?.trim() || null });
