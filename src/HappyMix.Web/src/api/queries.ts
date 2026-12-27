import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';
import type { ClipSearch } from '@/clips/choice';
import type { ComboFilter } from '@/features/combos';
import type { Season } from '@/features/seasons';
import { setCsrfToken } from './client';
import * as api from './generated';

const seconds = 1000;

type ItemQuery = Omit<NonNullable<api.GetInventoryItemsData['query']>, 'member' | 'page' | 'search' | 'tags'>;
type ItemSearch = ItemQuery & { q?: string; tags?: string };
const itemQuery = ({ q, tags, ...rest }: ItemSearch) => ({ ...rest, search: q, tags: tags?.split(',') });

/** What the price changes of an inventory are compared with. */
export interface ChangeChoice {
  days: number;
  game?: api.InventoryGame;
  sort: api.ChangeOrder;
}

export type LogChoice = Omit<NonNullable<api.GetLogsData['query']>, 'before' | 'after'>;

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: async () => {
    const { data } = await api.getSession({ throwOnError: true });
    setCsrfToken(data.csrfToken);
    return data;
  },
  staleTime: Number.POSITIVE_INFINITY,
});

export const serversQuery = queryOptions({
  queryKey: ['servers'],
  queryFn: async () => (await api.getServers({ throwOnError: true })).data,
  staleTime: 300 * seconds,
});

/** Everything of one server is under ['server', id], so leaving a server or a live message can refresh a part of it. */
export const serverQueries = (guildId: string) => {
  const path = { guildId };
  const key = ['server', guildId] as const;
  return {
    key,
    settings: queryOptions({
      queryKey: [...key, 'settings'],
      queryFn: async () => (await api.getSettings({ path, throwOnError: true })).data,
    }),
    sounds: queryOptions({
      queryKey: [...key, 'settings', 'sounds'],
      queryFn: async () => (await api.getSounds({ path, throwOnError: true })).data,
    }),
    memberChoices: queryOptions({
      queryKey: [...key, 'settings', 'members'],
      queryFn: async () => (await api.getMemberChoices({ path, throwOnError: true })).data,
      staleTime: 30 * seconds,
    }),
    memberRecord: (memberId: string) =>
      queryOptions({
        queryKey: [...key, 'settings', 'members', memberId],
        queryFn: async () => (await api.getMemberRecord({ path: { ...path, memberId }, throwOnError: true })).data,
      }),
    logs: (query: LogChoice) =>
      infiniteQueryOptions({
        queryKey: [...key, 'logs', query],
        queryFn: async ({ pageParam }) =>
          (await api.getLogs({ path, query: { ...query, before: pageParam }, throwOnError: true })).data,
        initialPageParam: undefined as number | undefined,
        getNextPageParam: (last) => (last.hasMore ? last.lines.at(-1)?.id : undefined),
        // The list stays while another choice loads.
        placeholderData: keepPreviousData,
      }),
    activity: (days?: number) =>
      queryOptions({
        queryKey: [...key, 'activity', days ?? 'all'],
        queryFn: async () => (await api.getActivity({ path, query: { days }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        placeholderData: keepPreviousData,
      }),
    idle: (days: number) =>
      queryOptions({
        queryKey: [...key, 'activity', 'idle', days],
        queryFn: async () => (await api.getIdle({ path, query: { days }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    membership: queryOptions({
      queryKey: [...key, 'membership'],
      queryFn: async () => (await api.getMembership({ path, throwOnError: true })).data,
    }),
    roles: queryOptions({
      queryKey: [...key, 'roles'],
      queryFn: async () => (await api.getRoles({ path, throwOnError: true })).data,
      staleTime: 30 * seconds,
    }),
    /** Whether the roles can stand in this order without changing anybody's rights. */
    roleOrder: (before: string[], order: string[]) =>
      queryOptions({
        queryKey: [...key, 'roles', 'order', before, order],
        queryFn: async () => (await api.previewRoleOrder({ path, body: { before, order }, throwOnError: true })).data,
        retry: false,
      }),
    /** What giving someone exactly these rights would change. */
    rightsPreview: (memberId: string, rights: string[]) =>
      queryOptions({
        queryKey: [...key, 'roles', 'preview', memberId, rights],
        queryFn: async () =>
          (await api.previewRights({ path: { ...path, memberId }, body: { rights }, throwOnError: true })).data,
        placeholderData: keepPreviousData,
      }),
    accountLinks: queryOptions({
      queryKey: [...key, 'account-links'],
      queryFn: async () => (await api.getAccountLinks({ path, throwOnError: true })).data,
    }),
    linkPreview: (primaryId: string, alternateId: string) =>
      queryOptions({
        queryKey: [...key, 'account-links', primaryId, alternateId],
        queryFn: async () =>
          (await api.previewAccountLink({ path, query: { primaryId, alternateId }, throwOnError: true })).data,
      }),
    botSettings: queryOptions({
      queryKey: [...key, 'bot', 'settings'],
      queryFn: async () => (await api.getBotSettings({ path, throwOnError: true })).data,
    }),
    jobs: queryOptions({
      queryKey: [...key, 'bot', 'jobs'],
      queryFn: async () => (await api.getJobs({ path, throwOnError: true })).data,
      refetchInterval: 10 * seconds,
    }),
    queues: queryOptions({
      queryKey: [...key, 'bot', 'queues'],
      queryFn: async () => (await api.getQueues({ path, throwOnError: true })).data,
      refetchInterval: 60 * seconds,
    }),
    limits: queryOptions({
      queryKey: [...key, 'bot', 'limits'],
      queryFn: async () => (await api.getLimits({ path, throwOnError: true })).data,
      staleTime: Number.POSITIVE_INFINITY,
    }),
    details: queryOptions({
      queryKey: [...key, 'details'],
      queryFn: async () => (await api.getServer({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    people: queryOptions({
      queryKey: [...key, 'people'],
      queryFn: async () => {
        const { data } = await api.getPeople({ path, throwOnError: true });
        return new Map(data.map((person) => [person.id, person]));
      },
      staleTime: 300 * seconds,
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
    myGames: queryOptions({
      queryKey: [...key, 'my-games', 'list'],
      queryFn: async () => (await api.getMyGames({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    myPlay: queryOptions({
      queryKey: [...key, 'my-games', 'play'],
      queryFn: async () => (await api.getMyPlay({ path, throwOnError: true })).data,
      refetchInterval: 60 * seconds,
    }),
    myGameAccounts: queryOptions({
      queryKey: [...key, 'my-games', 'accounts'],
      queryFn: async () => (await api.getMyGameAccounts({ path, throwOnError: true })).data,
    }),
    myStats: (season?: Season) =>
      queryOptions({
        queryKey: [...key, 'my-games', 'stats', season ?? null],
        queryFn: async () =>
          (await api.getMyStats({ path, query: { season: season?.toString() }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        placeholderData: keepPreviousData,
      }),
    myShare: queryOptions({
      queryKey: [...key, 'share'],
      queryFn: async () => (await api.getMyProfileShare({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    profile: (memberId: string) =>
      queryOptions({
        queryKey: [...key, 'profiles', memberId],
        queryFn: async () => (await api.getMemberProfile({ path: { ...path, memberId }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    myActivity: (days?: number) =>
      queryOptions({
        queryKey: [...key, 'my-activity', days ?? 'all'],
        queryFn: async () => (await api.getMyActivity({ path, query: { days }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        placeholderData: (before) => before,
      }),
    myAccounts: queryOptions({
      queryKey: [...key, 'my-accounts', 'list'],
      queryFn: async () => (await api.getMyAccounts({ path, throwOnError: true })).data,
    }),
    /** A link made by another account; it can't be used twice, so nothing asks again. */
    accountRequest: (requestId: string, token: string) =>
      queryOptions({
        queryKey: [...key, 'my-accounts', 'request', requestId],
        queryFn: async () =>
          (await api.previewAccountRequest({ path: { ...path, requestId }, body: { token }, throwOnError: true })).data,
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
      }),
    unlinkPreview: (accountId: string) =>
      queryOptions({
        queryKey: [...key, 'my-accounts', 'unlink', accountId],
        queryFn: async () => (await api.previewUnlink({ path: { ...path, accountId }, throwOnError: true })).data,
        retry: false,
      }),
    navigation: queryOptions({
      queryKey: [...key, 'navigation'],
      queryFn: async () => (await api.getNavigation({ path, throwOnError: true })).data,
    }),
    bar: queryOptions({
      queryKey: [...key, 'bar'],
      queryFn: async () => (await api.getBar({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    pins: queryOptions({
      queryKey: [...key, 'pins'],
      queryFn: async () => (await api.getPins({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    notices: queryOptions({
      queryKey: [...key, 'notices'],
      queryFn: async () => (await api.getNotices({ path, throwOnError: true })).data,
    }),
    layout: queryOptions({
      queryKey: [...key, 'layout'],
      queryFn: async () => (await api.getHomeLayout({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    yours: queryOptions({
      queryKey: [...key, 'home', 'yours'],
      queryFn: async () => (await api.getHomeYours({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    needs: queryOptions({
      queryKey: [...key, 'home', 'needs'],
      queryFn: async () => (await api.getHomeNeeds({ path, throwOnError: true })).data,
    }),
    happening: queryOptions({
      queryKey: [...key, 'home', 'happening'],
      queryFn: async () => (await api.getHomeHappening({ path, throwOnError: true })).data,
      // Scores of live matches are fetched by the bot every minute.
      refetchInterval: 60 * seconds,
    }),
    next: queryOptions({
      queryKey: [...key, 'home', 'next'],
      queryFn: async () => (await api.getHomeNext({ path, throwOnError: true })).data,
    }),
    groups: queryOptions({
      queryKey: [...key, 'home', 'groups'],
      queryFn: async () => (await api.getHomeGroups({ path, throwOnError: true })).data,
    }),
    week: queryOptions({
      queryKey: [...key, 'home', 'week'],
      queryFn: async () => (await api.getHomeWeek({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    voice: queryOptions({
      queryKey: [...key, 'home', 'voice'],
      queryFn: async () => (await api.getHomeVoice({ path, throwOnError: true })).data,
      refetchInterval: 120 * seconds,
    }),
    soundpad: queryOptions({
      queryKey: [...key, 'home', 'soundpad'],
      queryFn: async () => (await api.getHomeSoundpad({ path, throwOnError: true })).data,
      refetchInterval: 60 * seconds,
    }),
    free: queryOptions({
      queryKey: [...key, 'home', 'free'],
      queryFn: async () => (await api.getHomeFree({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    clips: queryOptions({
      queryKey: [...key, 'home', 'clips'],
      queryFn: async () => (await api.getHomeClips({ path, throwOnError: true })).data,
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
    eventNotifications: (eventId: string) =>
      queryOptions({
        queryKey: [...key, 'event-notifications', eventId],
        queryFn: async () => (await api.getEventNotifications({ path: { ...path, eventId }, throwOnError: true })).data,
      }),
    commands: queryOptions({
      queryKey: [...key, 'commands'],
      queryFn: async () => (await api.getCommands({ path, throwOnError: true })).data,
      staleTime: Number.POSITIVE_INFINITY,
    }),
    eventGroups: queryOptions({
      queryKey: [...key, 'plan', 'groups'],
      queryFn: async () => (await api.getEventGroups({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    votes: queryOptions({
      queryKey: [...key, 'plan', 'votes'],
      queryFn: async () => (await api.getVotes({ path, throwOnError: true })).data,
    }),
    voteForm: (groupId?: string) =>
      queryOptions({
        queryKey: [...key, 'plan', 'vote-form', groupId ?? ''],
        queryFn: async () => (await api.getVoteForm({ path, query: { groupId }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    media: (kind: string, text: string) =>
      queryOptions({
        queryKey: [...key, 'plan', 'media', kind, text],
        queryFn: async ({ signal }) =>
          (await api.findMedia({ path, query: { kind, text }, signal, throwOnError: true })).data,
        staleTime: 300 * seconds,
        enabled: text.length > 1,
      }),
    teams: (game: string, text: string) =>
      queryOptions({
        queryKey: [...key, 'teams', game, text],
        queryFn: async ({ signal }) =>
          (await api.findTeams({ path: { ...path, game }, query: { text }, signal, throwOnError: true })).data,
        staleTime: 300 * seconds,
        enabled: text.length > 1,
      }),
    myWeek: queryOptions({
      queryKey: [...key, 'plan', 'hours', 'week'],
      queryFn: async () => (await api.getMyWeek({ path, throwOnError: true })).data,
    }),
    myDays: queryOptions({
      queryKey: [...key, 'plan', 'hours', 'days'],
      queryFn: async () => (await api.getMyDays({ path, throwOnError: true })).data,
    }),
    /** Who is free on a date: a group, some people, or everyone. */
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
    groupStats: (groupId: string, season?: Season) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'stats', season ?? null],
        queryFn: async () =>
          (
            await api.getGroupStats({
              path: { ...path, groupId },
              query: { season: season?.toString() },
              throwOnError: true,
            })
          ).data,
        staleTime: 300 * seconds,
        placeholderData: keepPreviousData,
      }),
    watchlist: (groupId: string) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'watchlist'],
        queryFn: async () => (await api.getGroupWatchlist({ path: { ...path, groupId }, throwOnError: true })).data,
      }),
    groupNotifications: (groupId: string) =>
      queryOptions({
        queryKey: [...key, 'groups', groupId, 'notifications'],
        queryFn: async () => (await api.getGroupNotifications({ path: { ...path, groupId }, throwOnError: true })).data,
      }),
    voiceMap: (memberId?: string) =>
      queryOptions({
        queryKey: [...key, 'plan', 'voice', memberId ?? ''],
        queryFn: async () => (await api.getVoiceMap({ path, query: { memberId }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    inventory: (member?: string) =>
      queryOptions({
        queryKey: [...key, 'inventory', 'of', member ?? ''],
        queryFn: async () => (await api.getInventory({ path, query: { member }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    itemChanges: (member: string | undefined, choice: ChangeChoice) =>
      queryOptions({
        queryKey: [...key, 'inventory', 'changes', member ?? '', choice],
        queryFn: async () =>
          (await api.getItemChanges({ path, query: { member, ...choice }, throwOnError: true })).data,
        placeholderData: keepPreviousData,
        staleTime: 60 * seconds,
      }),
    inventoryItems: (member: string | undefined, choice: ItemSearch) =>
      infiniteQueryOptions({
        queryKey: [...key, 'inventory', 'items', member ?? '', choice],
        queryFn: async ({ pageParam: page }) =>
          (await api.getInventoryItems({ path, query: { ...itemQuery(choice), member, page }, throwOnError: true }))
            .data,
        initialPageParam: 1,
        getNextPageParam: (last, _, page) => (last.hasMore ? page + 1 : undefined),
        placeholderData: keepPreviousData,
        staleTime: 60 * seconds,
      }),
    marketItems: (choice: ItemSearch) =>
      infiniteQueryOptions({
        queryKey: [...key, 'inventory', 'market', choice],
        queryFn: async ({ pageParam: page }) =>
          (await api.getMarketItems({ path, query: { ...itemQuery(choice), page }, throwOnError: true })).data,
        initialPageParam: 1,
        getNextPageParam: (last, _, page) => (last.hasMore ? page + 1 : undefined),
        placeholderData: keepPreviousData,
        staleTime: 60 * seconds,
      }),
    clipList: (choice: ClipSearch) =>
      infiniteQueryOptions({
        queryKey: [...key, 'clips', 'list', choice],
        queryFn: async ({ pageParam: page }) =>
          (await api.getClips({ path, query: { ...choice, page }, throwOnError: true })).data,
        initialPageParam: 1,
        getNextPageParam: (last, _, page) => (last.hasMore ? page + 1 : undefined),
        placeholderData: keepPreviousData,
        // A clip taken off the favorites stays until the list is opened again.
        staleTime: 0,
        refetchOnWindowFocus: false,
      }),
    clip: (clipId: string) =>
      queryOptions({
        queryKey: [...key, 'clips', 'one', clipId],
        queryFn: async () => (await api.getClip({ path: { ...path, clipId }, throwOnError: true })).data,
        retry: false,
      }),
    clipChannels: queryOptions({
      queryKey: [...key, 'clip-channels'],
      queryFn: async () => (await api.getClipChannels({ path, throwOnError: true })).data,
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
    penalties: queryOptions({
      queryKey: [...key, 'coins', 'penalties'],
      queryFn: async () => (await api.getPenalties({ path, throwOnError: true })).data,
    }),
    backgrounds: queryOptions({
      queryKey: [...key, 'backgrounds'],
      queryFn: async () => (await api.getBackgrounds({ path, throwOnError: true })).data,
    }),
    looks: queryOptions({
      queryKey: [...key, 'looks', 'mine'],
      queryFn: async () => (await api.getLooks({ path, throwOnError: true })).data,
    }),
    looksForAdmins: queryOptions({
      queryKey: [...key, 'looks', 'manage'],
      queryFn: async () => (await api.getLooksForAdmins({ path, throwOnError: true })).data,
    }),
    animeNow: queryOptions({
      queryKey: [...key, 'anime', 'now'],
      queryFn: async () => (await api.getAnimeNow({ path, throwOnError: true })).data,
      // An episode whose time has come counts as out.
      staleTime: 60 * seconds,
      refetchInterval: 300 * seconds,
    }),
    animeNext: queryOptions({
      queryKey: [...key, 'anime', 'next'],
      queryFn: async () => (await api.getAnimeNext({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    /** The server asks for these once a day. */
    animeAnnounced: queryOptions({
      queryKey: [...key, 'anime', 'announced'],
      queryFn: async () => (await api.getAnimeAnnounced({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    /** Under the groups: it is renewed with their watchlists. */
    animeWatchlists: queryOptions({
      queryKey: [...key, 'groups', 'anime-watchlists'],
      queryFn: async () => (await api.getAnimeWatchlists({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    esportsWeek: (game: string) =>
      queryOptions({
        queryKey: [...key, 'esports', game, 'week'],
        queryFn: async () => (await api.getEsportsWeek({ path: { ...path, game }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        // Scores of a running match change.
        refetchInterval: 120 * seconds,
      }),
    esportsStages: (game: string) =>
      queryOptions({
        queryKey: [...key, 'esports', game, 'stages'],
        queryFn: async () => (await api.getEsportsStages({ path: { ...path, game }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    esportsTeams: (game: string, team?: number) =>
      queryOptions({
        queryKey: [...key, 'esports', game, 'teams', team ?? 0],
        queryFn: async () =>
          (await api.getEsportsTeams({ path: { ...path, game }, query: { team }, throwOnError: true })).data,
        staleTime: 60 * seconds,
        placeholderData: keepPreviousData,
      }),
    serverStats: (game: api.StatsGame, season?: Season) =>
      queryOptions({
        queryKey: [...key, 'game-stats', game, season ?? null],
        queryFn: async () =>
          (
            await api.getServerStats({
              path: { ...path, game },
              query: { season: season?.toString() },
              throwOnError: true,
            })
          ).data,
        staleTime: 60 * seconds,
        placeholderData: keepPreviousData,
      }),
    dotaMeta: (query: { position?: number; rank?: api.MetaRank; patch?: api.MetaPatch }) =>
      queryOptions({
        queryKey: [...key, 'dota-meta', query],
        queryFn: async () => (await api.getDotaMeta({ path, query, throwOnError: true })).data,
        staleTime: 600 * seconds,
        placeholderData: keepPreviousData,
      }),
    heroCombos: (query: ComboFilter) =>
      queryOptions({
        queryKey: [...key, 'hero-combos', query],
        queryFn: async () => (await api.getHeroCombos({ path, query, throwOnError: true })).data,
        staleTime: 600 * seconds,
        placeholderData: keepPreviousData,
      }),
    faceit: (season?: Season) =>
      queryOptions({
        queryKey: [...key, 'faceit', 'players', season ?? null],
        queryFn: async () =>
          (await api.getFaceit({ path, query: { season: season?.toString() }, throwOnError: true })).data,
        staleTime: 300 * seconds,
        placeholderData: keepPreviousData,
      }),
    faceitMaps: (members: string[], season: Season) =>
      queryOptions({
        queryKey: [...key, 'faceit', 'maps', members.toSorted(), season],
        queryFn: async () =>
          (await api.getFaceitMaps({ path, query: { members, season: String(season) }, throwOnError: true })).data,
        enabled: members.length > 0,
        staleTime: 300 * seconds,
        placeholderData: keepPreviousData,
      }),
    metaPosts: queryOptions({
      queryKey: [...key, 'meta-posts'],
      queryFn: async () => (await api.getMetaPosts({ path, throwOnError: true })).data,
    }),
    lineups: queryOptions({
      queryKey: [...key, 'lineups', 'all'],
      queryFn: async () => (await api.getLineups({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    lineupChannels: queryOptions({
      queryKey: [...key, 'lineups', 'channels'],
      queryFn: async () => (await api.getLineupChannels({ path, throwOnError: true })).data,
      // While old messages are read, the counts grow.
      refetchInterval: (query) => (query.state.data?.scan?.running ? 3 * seconds : false),
    }),
    phasmophobia: queryOptions({
      queryKey: [...key, 'phasmophobia'],
      queryFn: async () => (await api.getPhasmophobia({ path, throwOnError: true })).data,
      // Built into the bot.
      staleTime: Number.POSITIVE_INFINITY,
    }),
    phasmoMaps: queryOptions({
      queryKey: [...key, 'phasmophobia-maps'],
      queryFn: async () => (await api.getPhasmoMaps({ path, throwOnError: true })).data,
      staleTime: Number.POSITIVE_INFINITY,
    }),
    phasmoData: queryOptions({
      queryKey: [...key, 'phasmophobia-data'],
      queryFn: async () => (await api.getPhasmoData({ path, throwOnError: true })).data,
      staleTime: 600 * seconds,
    }),
    battlegrounds: queryOptions({
      queryKey: [...key, 'battlegrounds'],
      queryFn: async () => (await api.getBattlegrounds({ path, throwOnError: true })).data,
      staleTime: 600 * seconds,
      // The very first time the bot is still reading them.
      refetchInterval: (query) => (query.state.data && !query.state.data.build ? 10 * seconds : false),
    }),
    battlegroundsPatch: (build: number) =>
      queryOptions({
        queryKey: [...key, 'battlegrounds', 'patch', build],
        queryFn: async () => (await api.getBattlegroundsPatch({ path: { ...path, build }, throwOnError: true })).data,
        staleTime: Number.POSITIVE_INFINITY,
      }),
    news: queryOptions({
      queryKey: [...key, 'news', 'games'],
      queryFn: async () => (await api.getNews({ path, throwOnError: true })).data,
      staleTime: 30 * seconds,
    }),
    newsPosts: queryOptions({
      queryKey: [...key, 'news', 'posts'],
      queryFn: async () => (await api.getNewsPosts({ path, throwOnError: true })).data,
      staleTime: 300 * seconds,
    }),
    /** The calendar from one day to another. */
    calendar: (from: string, to: string) =>
      queryOptions({
        queryKey: [...key, 'calendar', 'days', from, to],
        queryFn: async () => (await api.getCalendar({ path, query: { from, to }, throwOnError: true })).data,
        staleTime: 60 * seconds,
      }),
    /** What comes out from the reader's own lists. Under the groups: it is renewed with their watchlists. */
    calendarReleases: (from: string, to: string) =>
      queryOptions({
        queryKey: [...key, 'groups', 'calendar-releases', from, to],
        queryFn: async () => (await api.getCalendarReleases({ path, query: { from, to }, throwOnError: true })).data,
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
    places: queryOptions({
      queryKey: [...key, 'places'],
      queryFn: async () => (await api.getPlaces({ path, throwOnError: true })).data,
      staleTime: 60 * seconds,
    }),
    crew: queryOptions({
      queryKey: [...key, 'barotrauma', 'crew'],
      queryFn: async () => (await api.getCrew({ path, throwOnError: true })).data,
      staleTime: 30 * seconds,
    }),
    barotraumaWiki: queryOptions({
      queryKey: [...key, 'barotrauma-wiki'],
      queryFn: async () => (await api.getBarotraumaWiki({ path, throwOnError: true })).data,
      staleTime: Number.POSITIVE_INFINITY,
    }),
    mods: (groupId?: string) =>
      queryOptions({
        queryKey: [...key, 'barotrauma', 'mods', groupId ?? null],
        queryFn: async () => (await api.getMods({ path, query: { groupId }, throwOnError: true })).data,
        staleTime: 30 * seconds,
      }),
    crewRoles: queryOptions({
      queryKey: [...key, 'barotrauma', 'roles'],
      queryFn: async () => (await api.getCrewRoles({ path, throwOnError: true })).data,
      staleTime: 10 * seconds,
    }),
    streaks: queryOptions({
      queryKey: [...key, 'streaks'],
      queryFn: async () => (await api.getStreaks({ path, throwOnError: true })).data,
      staleTime: 30 * seconds,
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
    itemAlerts: queryOptions({
      queryKey: [...key, 'inventory', 'alerts'],
      queryFn: async () => (await api.getItemAlerts({ path, throwOnError: true })).data,
    }),
    inventoryBoard: queryOptions({
      queryKey: [...key, 'inventory', 'board'],
      queryFn: async () => (await api.getInventoryBoard({ path, throwOnError: true })).data,
    }),
    inventoryQueue: (mine: boolean) =>
      queryOptions({
        queryKey: [...key, 'inventory', 'queue', mine],
        queryFn: async () => (await api.getInventoryQueue({ path, query: { mine }, throwOnError: true })).data,
        placeholderData: keepPreviousData,
      }),
  };
};

export type ServerQueries = ReturnType<typeof serverQueries>;
