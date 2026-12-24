import type { FoundPlace, PlaceCard, PlaceKind, VisitCard, VisitInput } from '@/api/generated';
import { metres, type Point } from './map';

export const placeParts = [['places']];

export const placeKinds: PlaceKind[] = [
  'cafe',
  'restaurant',
  'bar',
  'fun',
  'culture',
  'nature',
  'city',
  'shop',
  'stay',
  'other',
];
export const prices = [1, 2, 3] as const;

export const mostName = 80;
export const mostReview = 1000;
export const mostWith = 20;

/** "★★★★☆" */
export const starsText = (stars: number) => '★'.repeat(Math.round(stars)) + '☆'.repeat(5 - Math.round(stars));

/** 4.5 has a digit after the point, 4 has none. */
export const digitsOf = (stars: number) => (Number.isInteger(stars) ? 0 : 1);

export interface PlaceChoice {
  text: string;
  kind: PlaceKind | '';
  price: '' | '1' | '2' | '3';
  /** Someone who was there, by their own visit or someone else's. */
  who: string;
}
export const everyPlace: PlaceChoice = { text: '', kind: '', price: '', who: '' };

/** The places that fit, the last visited first. */
export function placesFor(places: PlaceCard[], { text, kind, price, who }: PlaceChoice) {
  const search = text.trim().toLocaleLowerCase();
  const last = ({ visits }: PlaceCard) => visits[0]?.day ?? '';
  return places
    .filter(
      (place) =>
        place.name.toLocaleLowerCase().includes(search) &&
        (!kind || place.kind === kind) &&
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
