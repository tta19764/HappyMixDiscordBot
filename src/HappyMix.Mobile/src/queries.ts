import { keepPreviousData, queryOptions } from '@tanstack/react-query';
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

/** Whether HappyMix can send notifications, and whether this phone gets them. */
export const pushQuery = queryOptions({
  queryKey: ['push'],
  queryFn: async () => (await api.getPhonePush({ throwOnError: true })).data,
  staleTime: Number.POSITIVE_INFINITY,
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
    groupList: queryOptions({
      queryKey: [...key, 'groups', 'list'],
      queryFn: async () => (await api.getGroups({ path, throwOnError: true })).data,
    }),
    group: (groupId: string) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'page'],
        queryFn: async () => (await api.getGroup({ path: { ...path, groupId }, throwOnError: true })).data,
        // Games seen through Steam change without a message to the page.
        refetchInterval: 60 * seconds,
      }),
    groupWeek: (groupId: string) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'week'],
        queryFn: async () => (await api.getGroupWeek({ path: { ...path, groupId }, throwOnError: true })).data,
      }),
    watchlist: (groupId: string) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'watchlist'],
        queryFn: async () => (await api.getGroupWatchlist({ path: { ...path, groupId }, throwOnError: true })).data,
      }),
    media: (kind: string, text: string) =>
      queryOptions({
        queryKey: [...key, 'plan', 'media', kind, text],
        queryFn: async ({ signal }) =>
          (await api.findMedia({ path, query: { kind, text }, signal, throwOnError: true })).data,
        staleTime: 300 * seconds,
        enabled: text.length > 1,
      }),
    /** The calendar from one day to another. */
    calendar: (from: string, to: string) =>
      queryOptions({
        queryKey: [...key, 'calendar', 'days', from, to],
        queryFn: async () => (await api.getCalendar({ path, query: { from, to }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    celebrations: queryOptions({
      queryKey: [...key, 'calendar', 'celebrations'],
      queryFn: async () => (await api.getCelebrations({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    vacations: queryOptions({
      queryKey: [...key, 'calendar', 'vacations'],
      queryFn: async () => (await api.getVacations({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    parcels: queryOptions({
      queryKey: [...key, 'parcels'],
      queryFn: async () => (await api.getParcels({ path, throwOnError: true })).data,
      staleTime: 30 * seconds,
    }),
    parcelRoad: (id: string) =>
      queryOptions({
        queryKey: [...key, 'parcels', id, 'road'],
        queryFn: async () => (await api.getParcelRoad({ path: { ...path, id }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    eventGroups: queryOptions({
      queryKey: [...key, 'plan', 'groups'],
      queryFn: async () => (await api.getEventGroups({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    voteForm: (groupId?: string) =>
      queryOptions({
        queryKey: [...key, 'plan', 'vote-form', groupId ?? ''],
        queryFn: async () => (await api.getVoteForm({ path, query: { groupId }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    myWeek: queryOptions({
      queryKey: [...key, 'plan', 'hours', 'week'],
      queryFn: async () => (await api.getMyWeek({ path, throwOnError: true })).data,
    }),
    board: (who: { groupId?: string; people?: string[] }, date?: string) =>
      queryOptions({
        queryKey: [
          ...key,
          'plan',
          'hours',
          'board',
          who.groupId ?? '',
          who.people?.toSorted().join() ?? '',
          date ?? '',
        ],
        queryFn: async () => (await api.getPlanBoard({ path, query: { ...who, date }, throwOnError: true })).data,
      }),
    card: (memberId: string) =>
      queryOptions({
        queryKey: [...key, 'cards', memberId],
        queryFn: async () => (await api.getMemberCard({ path: { ...path, memberId }, throwOnError: true })).data,
        staleTime: 15 * seconds,
      }),
    members: queryOptions({
      queryKey: [...key, 'members', 'all'],
      queryFn: async () => (await api.getMembers({ path, throwOnError: true })).data,
      staleTime: 15 * seconds,
      refetchInterval: 60 * seconds,
    }),
    membersGames: (all: boolean, search: string) =>
      queryOptions({
        queryKey: [...key, 'members', 'games', all, search],
        queryFn: async () => (await api.getMembersGames({ path, query: { all, search }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    birthdays: queryOptions({
      queryKey: [...key, 'members', 'birthdays'],
      queryFn: async () => (await api.getBirthdays({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    leaderboard: queryOptions({
      queryKey: [...key, 'leaderboard'],
      queryFn: async () => (await api.getLeaderboard({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    profile: (memberId: string) =>
      queryOptions({
        queryKey: [...key, 'profiles', memberId],
        queryFn: async () => (await api.getMemberProfile({ path: { ...path, memberId }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    yours: queryOptions({
      queryKey: [...key, 'home', 'yours'],
      queryFn: async () => (await api.getHomeYours({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    soundpadPage: queryOptions({
      queryKey: [...key, 'soundpad'],
      queryFn: async () => (await api.getSoundpad({ path, throwOnError: true })).data,
      refetchInterval: 60 * seconds,
    }),
    coins: queryOptions({
      queryKey: [...key, 'coins', 'mine'],
      queryFn: async () => (await api.getCoins({ path, throwOnError: true })).data,
    }),
    coinBoard: (period: api.CoinPeriod) =>
      queryOptions({
        queryKey: [...key, 'coins', 'board', period],
        queryFn: async () => (await api.getCoinBoard({ path, query: { period }, throwOnError: true })).data,
      }),
    esportsWeek: (game: string) =>
      queryOptions({
        queryKey: [...key, 'esports', game, 'week'],
        queryFn: async () => (await api.getEsportsWeek({ path: { ...path, game }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        // Scores of a running match change.
        refetchInterval: 120 * seconds,
      }),
    esportsTeams: (game: string, team?: number) =>
      queryOptions({
        queryKey: [...key, 'esports', game, 'teams', team ?? 0],
        queryFn: async () =>
          (await api.getEsportsTeams({ path: { ...path, game }, query: { team }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        placeholderData: keepPreviousData,
      }),
    groupNotifications: (groupId: string) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'notifications'],
        queryFn: async () => (await api.getGroupNotifications({ path: { ...path, groupId }, throwOnError: true })).data,
      }),
  };
};

export type ServerQueries = ReturnType<typeof serverQueries>;
