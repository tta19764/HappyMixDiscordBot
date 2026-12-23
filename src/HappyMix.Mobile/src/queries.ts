import { queryOptions } from '@tanstack/react-query';
import * as api from '@/api/generated';

const seconds = 1000;

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: async () => (await api.getSession({ throwOnError: true })).data,
  staleTime: Number.POSITIVE_INFINITY,
});

export const serversQuery = queryOptions({
  queryKey: ['servers'],
  queryFn: async () => (await api.getServers({ throwOnError: true })).data,
  staleTime: 300 * seconds,
});

/** The same keys as on the site, because live messages name parts by them (topics.ts). */
export const serverQueries = (guildId: string) => {
  const path = { guildId };
  const key = ['server', guildId] as const;
  return {
    key,
    details: queryOptions({
      queryKey: [...key, 'details'],
      queryFn: async () => (await api.getServer({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    people: queryOptions({
      queryKey: [...key, 'people'],
      queryFn: async () =>
        new Map((await api.getPeople({ path, throwOnError: true })).data.map((one) => [one.id, one])),
      staleTime: 300 * seconds,
    }),
    layout: queryOptions({
      queryKey: [...key, 'home', 'layout'],
      queryFn: async () => (await api.getHomeLayout({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    needs: queryOptions({
      queryKey: [...key, 'home', 'needs'],
      queryFn: async () => (await api.getHomeNeeds({ path, throwOnError: true })).data,
    }),
    next: queryOptions({
      queryKey: [...key, 'home', 'next'],
      queryFn: async () => (await api.getHomeNext({ path, throwOnError: true })).data,
    }),
    groups: queryOptions({
      queryKey: [...key, 'home', 'groups'],
      queryFn: async () => (await api.getHomeGroups({ path, throwOnError: true })).data,
    }),
    voice: queryOptions({
      queryKey: [...key, 'home', 'voice'],
      queryFn: async () => (await api.getHomeVoice({ path, throwOnError: true })).data,
      refetchInterval: 120 * seconds,
    }),
    free: queryOptions({
      queryKey: [...key, 'home', 'free'],
      queryFn: async () => (await api.getHomeFree({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    events: queryOptions({
      queryKey: [...key, 'plan', 'events'],
      queryFn: async () => (await api.getEvents({ path, throwOnError: true })).data,
    }),
    event: (eventId: string, date?: string) =>
      queryOptions({
        queryKey: [...key, 'plan', 'event', eventId, date ?? ''],
        queryFn: async () =>
          (await api.getEvent({ path: { ...path, eventId }, query: { date }, throwOnError: true })).data,
      }),
    votes: queryOptions({
      queryKey: [...key, 'plan', 'votes'],
      queryFn: async () => (await api.getVotes({ path, throwOnError: true })).data,
    }),
    myDays: queryOptions({
      queryKey: [...key, 'plan', 'hours', 'days'],
      queryFn: async () => (await api.getMyDays({ path, throwOnError: true })).data,
    }),
  };
};

export type ServerQueries = ReturnType<typeof serverQueries>;
