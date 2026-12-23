import { type DataTag, type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  answerEvent,
  answerVote,
  type HomeNeeds,
  type PlanEvent,
  type PlanEventDetails,
  type PlanVote,
  type PlanVotes,
} from '@/api/generated';
import { answeredDetails, answeredRow, type EventAnswer } from '@/plan/answered';
import { withChoice } from '@/plan/choice';
import { useServer, useText } from './server';
import type { T, TextKey } from './text';
import { useToast } from './ui';

/** Answers of "will you buy" and "will you play" votes are the same for everyone, so each reads them in their language. */
export const optionLabel = (
  t: T,
  vote: Pick<PlanVote, 'purpose'>,
  option: { position: number; label: string },
): string =>
  vote.purpose === 'buy' && option.position < 4
    ? t(`Buy_Option_${option.position}` as TextKey)
    : vote.purpose === 'play' && option.position < 3
      ? t(`Play_Option_${option.position}` as TextKey)
      : option.label;

type SetData = <D>(key: { queryKey: DataTag<QueryKey, D, Error> }, change: (old: D) => D) => void;

/** Something sent to the server, with what it says afterwards and which parts it makes old. */
export function useChange<V = void, R = unknown>({
  send,
  show,
  done,
  undo,
  after,
  parts,
}: {
  send: (value: V) => Promise<R>;
  /** Changes the screen at once; it goes back when the server refuses. */
  show?: (value: V, set: SetData) => void;
  done?: (value: V, result: R) => string;
  undo?: (value: V) => (() => Promise<unknown>) | undefined;
  after?: (value: V, result: R) => void;
  parts: string[][];
}) {
  const t = useText();
  const toast = useToast();
  const cache = useQueryClient();
  const { queries } = useServer();
  const refresh = () =>
    Promise.all(parts.map((part) => cache.invalidateQueries({ queryKey: [...queries.key, ...part] })));
  const fail = (error: Error) => toast({ text: error.message || t('Error_Save'), bad: true });
  return useMutation({
    mutationFn: send,
    onMutate: async (value) => {
      const before: [QueryKey, unknown][] = [];
      if (show) await Promise.all(parts.map((part) => cache.cancelQueries({ queryKey: [...queries.key, ...part] })));
      show?.(value, ({ queryKey }, change) => {
        const old = cache.getQueryData(queryKey);
        if (old === undefined) return;
        before.push([queryKey, old]);
        cache.setQueryData<unknown>(queryKey, change(old as never));
      });
      return before;
    },
    onError: (error, _, before) => {
      for (const [key, data] of before ?? []) cache.setQueryData(key, data);
      fail(error);
    },
    onSuccess: (result, value) => {
      const back = undo?.(value);
      if (done)
        toast({
          text: done(value, result),
          undo: back && (() => void back().catch(fail).finally(refresh)),
        });
      after?.(value, result);
    },
    onSettled: refresh,
  });
}

/** A change of a group. Discord may refuse the role that comes with it; the change itself is saved then. */
export function useGroupChange<V = void>({
  done,
  parts = [['groups'], ['home']],
  ...options
}: Omit<Parameters<typeof useChange<V>>[0], 'parts'> & { parts?: string[][] }) {
  const t = useText();
  return useChange<V>({
    parts,
    ...options,
    done:
      done &&
      ((value, result) =>
        (result as { data?: { roleSyncFailed?: boolean } } | undefined)?.data?.roleSyncFailed
          ? t('Grp_RoleFailed')
          : done(value, result)),
  });
}

/** Answers a date of an event: the screen changes at once and goes back when the server refuses. */
export function useEventAnswer() {
  const t = useText();
  const toast = useToast();
  const cache = useQueryClient();
  const { server, session, queries } = useServer();
  const { mutate } = useMutation({
    scope: { id: 'event' },
    mutationFn: ({ eventId, date, going, allDates }: EventAnswer) =>
      answerEvent({
        path: { guildId: server.id, eventId, date },
        body: { going, allDates: allDates ?? false },
        throwOnError: true,
      }),
    onMutate: async (answer) => {
      const events = queries.events.queryKey;
      const event = [...queries.key, 'plan', 'event', answer.eventId];
      const needs = queries.needs.queryKey;
      await Promise.all([events, event, needs].map((queryKey) => cache.cancelQueries({ queryKey })));
      const before = [events, event, needs].flatMap((queryKey) => cache.getQueriesData({ queryKey }));
      cache.setQueryData<PlanEvent[]>(events, (rows) => rows?.map((row) => answeredRow(row, answer, session.userId)));
      cache.setQueriesData<PlanEventDetails>(
        { queryKey: event },
        (old) => old && answeredDetails(old, answer, session.userId),
      );
      cache.setQueryData<HomeNeeds>(
        needs,
        (old) =>
          old && {
            ...old,
            invitations: old.invitations.filter(
              (item) => item.eventId !== answer.eventId || (!answer.allDates && item.date !== answer.date),
            ),
          },
      );
      return () => {
        for (const [key, data] of before) cache.setQueryData(key, data);
      };
    },
    onError: (error, _, back) => {
      back?.();
      toast({ text: error.message || t('Error_Save'), bad: true });
    },
    onSuccess: (_, answer) => {
      const { before, going, title, allDates } = answer;
      toast({
        text: allDates
          ? t(going ? 'Ev_DoneAllGoing' : 'Ev_DoneAllCant')
          : t(going ? 'Ev_DoneGoing' : 'Ev_DoneCant', title),
        undo:
          before !== null && before !== going && !allDates
            ? () => mutate({ ...answer, going: before, before: going })
            : undefined,
      });
    },
    onSettled: () => {
      for (const part of ['plan', 'home']) void cache.invalidateQueries({ queryKey: [...queries.key, part] });
    },
  });
  return mutate;
}

interface Choice {
  vote: Pick<PlanVote, 'pollId' | 'purpose' | 'mine'> & { options: { position: number; label: string }[] };
  positions: number[];
  /** Set when Undo brings an earlier choice back. */
  back?: boolean;
}

/** Votes at once; goes back when the server refuses. Taps on one vote are sent one after another. */
export function useVote() {
  const t = useText();
  const toast = useToast();
  const cache = useQueryClient();
  const { server, session, queries } = useServer();
  const { queryKey } = queries.votes;
  const { mutate } = useMutation({
    scope: { id: 'vote' },
    mutationKey: ['vote'],
    mutationFn: ({ vote, positions }: Choice) =>
      answerVote({ path: { guildId: server.id, pollId: vote.pollId }, body: { positions }, throwOnError: true }),
    onMutate: async ({ vote, positions }) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData<PlanVotes>(
        queryKey,
        (old) =>
          old && {
            ...old,
            open: old.open.map((item) =>
              item.pollId === vote.pollId ? withChoice(item, positions, session.userId) : item,
            ),
          },
      );
    },
    onError: (error) => toast({ text: error.message || t('Error_Save'), bad: true }),
    onSuccess: (_, { vote, positions, back }) => {
      if (back) return;
      const added = vote.options.find(
        (option) => positions.includes(option.position) && !vote.mine.includes(option.position),
      );
      toast({
        text: added ? t('Vote_Done', optionLabel(t, vote, added)) : t('Vote_TakenBack'),
        undo: () => mutate({ vote, positions: vote.mine, back: true }),
      });
    },
    onSettled: () => {
      // A list fetched between two taps would show the first one only.
      if (cache.isMutating({ mutationKey: ['vote'] }) > 1) return;
      for (const part of [
        ['plan', 'votes'],
        ['home', 'needs'],
      ])
        void cache.invalidateQueries({ queryKey: [...queries.key, ...part] });
    },
  });
  return mutate;
}
