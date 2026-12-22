import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { answerEvent, type PlanEvent, type PlanEventDetails } from '@/api/generated';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';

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

/** Answers a date of an event: the page changes at once and goes back when the server refuses. */
export function useEventAnswer() {
  const t = useText();
  const cache = useQueryClient();
  const { server, session, queries } = useServer();
  const { mutate } = useMutation({
    mutationFn: ({ eventId, date, going, allDates }: EventAnswer) =>
      answerEvent({
        path: { guildId: server.id, eventId, date },
        body: { going, allDates: allDates ?? false },
        throwOnError: true,
      }),
    onMutate: async (answer) => {
      const events = queries.events.queryKey;
      const event = [...queries.key, 'plan', 'event', answer.eventId];
      await Promise.all([cache.cancelQueries({ queryKey: events }), cache.cancelQueries({ queryKey: event })]);
      const list = cache.getQueryData(events);
      const details = cache.getQueriesData<PlanEventDetails>({ queryKey: event });
      cache.setQueryData(events, (rows) => rows?.map((row) => answeredRow(row, answer, session.userId)));
      cache.setQueriesData<PlanEventDetails>(
        { queryKey: event },
        (old) => old && answeredDetails(old, answer, session.userId),
      );
      return () => {
        cache.setQueryData(events, list);
        for (const [key, data] of details) cache.setQueryData(key, data);
      };
    },
    onError: (error, _, back) => {
      back?.();
      toast.error(error.message || t('Error_Save'));
    },
    onSuccess: (_, answer) => {
      const { before, going, title, allDates } = answer;
      toast.success(
        allDates ? t(going ? 'Ev_DoneAllGoing' : 'Ev_DoneAllCant') : t(going ? 'Ev_DoneGoing' : 'Ev_DoneCant', title),
        before !== null && before !== going && !allDates
          ? { action: { label: t('Undo'), onClick: () => mutate({ ...answer, going: before, before: going }) } }
          : undefined,
      );
    },
    onSettled: () => {
      for (const part of ['plan', 'home', 'navigation'])
        void cache.invalidateQueries({ queryKey: [...queries.key, part] });
    },
  });
  return mutate;
}
