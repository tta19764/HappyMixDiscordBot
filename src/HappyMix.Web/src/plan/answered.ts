import type { PlanEvent, PlanEventDetails } from '@/api/generated';

export interface EventAnswer {
  eventId: string;
  date: string;
  title: string;
  going: boolean;
  /** The answer until now; it can be brought back, but "no answer" can't. */
  before: boolean | null;
  allDates?: boolean;
}

const withMe = (ids: string[], me: string, going: boolean) => {
  const others = ids.filter((id) => id !== me);
  return going ? [...others, me] : others;
};

export const answeredRow = (row: PlanEvent, answer: EventAnswer, me: string): PlanEvent =>
  row.eventId === answer.eventId && !row.isOrganizer && (answer.allDates || row.date === answer.date)
    ? { ...row, mine: answer.going, going: withMe(row.going, me, answer.going) }
    : row;

export const answeredDetails = (event: PlanEventDetails, answer: EventAnswer, me: string): PlanEventDetails => {
  const change = (item: PlanEventDetails['date']) =>
    answer.allDates || item.date === answer.date
      ? { ...item, mine: answer.going, going: item.going + Number(answer.going) - Number(item.mine === true) }
      : item;
  return {
    ...event,
    date: change(event.date),
    dates: event.dates.map(change),
    people:
      answer.allDates || event.date.date === answer.date
        ? event.people.map((item) => (item.userId === me ? { ...item, answer: answer.going, withdrawn: false } : item))
        : event.people,
  };
};
