/**
 * When the event runs. This is all the list of games needs, so the rest of the guide loads only with its page.
 * docs/DOTA_EVENT.md tells how to change it for the next event.
 */
export interface EventDates {
  starts: string;
  /** The last day, or null while Valve names none. */
  ends: string | null;
  /** When somebody last made sure that the event still runs. */
  checked: string;
}

export const eventDates: EventDates = { starts: '2026-12-03', ends: null, checked: '2026-12-27' };

const day = 24 * 60 * 60 * 1000;
/** Without a last day the guide doubts after so many days without a check, and goes after more of them. */
const doubted = 45;
const forgotten = 120;
/** How long the guide of an event stays after its last day. */
const kept = 14;

export type EventState = 'soon' | 'running' | 'unsure' | 'over' | 'gone';

export function eventState(now = Date.now(), { starts, ends, checked }: EventDates = eventDates): EventState {
  if (now < Date.parse(starts)) return 'soon';
  if (ends) {
    const end = Date.parse(ends) + day;
    return now < end ? 'running' : now < end + kept * day ? 'over' : 'gone';
  }
  const since = now - Date.parse(checked);
  return since < doubted * day ? 'running' : since < forgotten * day ? 'unsure' : 'gone';
}

/** The days left, today included. */
export const daysLeft = (now = Date.now(), { ends }: EventDates = eventDates) =>
  ends ? Math.max(0, Math.ceil((Date.parse(ends) + day - now) / day)) : null;
