import type { QueryClient } from '@tanstack/react-query';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  type ErrorComponentProps,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { ActivityPage } from '@/admin/ActivityPage';
import { DeveloperPage } from '@/admin/DeveloperPage';
import { LinksPage } from '@/admin/LinksPage';
import { LogsPage } from '@/admin/LogsPage';
import { MemberPage } from '@/admin/MemberPage';
import { MembershipPage } from '@/admin/MembershipPage';
import { RolesPage } from '@/admin/roles/RolesPage';
import { MembersPage as MemberChoicesPage } from '@/settings/MembersPage';
import { SettingsPage } from '@/settings/SettingsPage';
import { SoundsPage } from '@/settings/SoundsPage';
import { ApiError } from './api/client';
import { serverQueries, serversQuery, sessionQuery } from './api/queries';
import { CalendarPage } from './calendar/CalendarPage';
import { ClipsPage } from './clips/ClipsPage';
import { type ClipChoice, readChoice as readClipChoice } from './clips/choice';
import { CoinsPage } from './coins/CoinsPage';
import { Icon } from './components/Icon';
import { Button, LinkButton, Skeleton } from './components/ui';
import { type EsportsGame, EsportsPage, esportsGames } from './esports/EsportsPage';
import { GamesPage } from './features/GamesPage';
import { MyGamesPage, type SteamOutcome, steamOutcomes } from './games/MyGamesPage';
import { GroupPage } from './groups/GroupPage';
import { GroupsPage } from './groups/GroupsPage';
import { type GroupView, groupViews } from './groups/rules';
import { HomePage } from './home/HomePage';
import { type ItemChoice, readChoice } from './inventory/filter';
import { InventoryPage } from './inventory/InventoryPage';
import { routeOf } from './lib/address';
import { useText } from './lib/useText';
import { NewsPage } from './news/NewsPage';
import { ParcelsPage } from './parcels/ParcelsPage';
import { ApproveAccountPage } from './people/ApproveAccountPage';
import { MyProfilePage, ProfilePage } from './people/ProfilePage';
import { PlacesPage } from './places/PlacesPage';
import { AvailabilityPage } from './plan/AvailabilityPage';
import { EventPage } from './plan/EventPage';
import { EventsPage } from './plan/EventsPage';
import { NewEventPage, type NewEventStart } from './plan/NewEventPage';
import { VotesPage } from './plan/VotesPage';
import { LeaderboardPage, type LeaderboardSearch } from './server/LeaderboardPage';
import { MembersPage } from './server/MembersPage';
import { type Board, boards } from './server/ranking';
import { HelpPage } from './shell/HelpPage';
import { Message } from './shell/Message';
import { ServerProvider } from './shell/ServerContext';
import { Shell } from './shell/Shell';
import { SoundpadPage } from './soundpad/SoundpadPage';
import { StreaksPage } from './streaks/StreaksPage';

const root = createRootRouteWithContext<{ queries: QueryClient }>()({
  component: Outlet,
  // The session brings the antiforgery token that every change needs.
  beforeLoad: ({ context }) => context.queries.ensureQueryData(sessionQuery),
  notFoundComponent: NotFound,
  errorComponent: ({ reset }) => <Failed retry={reset} />,
});

/** Old pages are sent here by the server, with their address; the browser keeps what followed its #. */
const oldPage = createRoute({
  getParentRoute: () => root,
  path: '/open',
  validateSearch: (search: Record<string, unknown>) => ({ page: typeof search.page === 'string' ? search.page : '' }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps: { page } }) => {
    if (/^\/info\/?$/.test(page)) {
      const server = await lastServer(context.queries);
      if (server)
        throw redirect({ to: '/servers/$serverId/help/{-$tab}', params: { serverId: server.id }, replace: true });
    }
    const route = routeOf(page + window.location.hash);
    throw redirect({
      ...(route ? { to: route.to as '/', search: route.search as never } : { to: '/' }),
      replace: true,
    });
  },
});

async function lastServer(queries: QueryClient) {
  const [session, servers] = await Promise.all([
    queries.ensureQueryData(sessionQuery),
    queries.ensureQueryData(serversQuery),
  ]);
  return servers.find((item) => item.id === session.lastServerId) ?? servers[0];
}

/** /app opens the server used last. */
const start = createRoute({
  getParentRoute: () => root,
  path: '/',
  loader: async ({ context }) => {
    const server = await lastServer(context.queries);
    if (server) throw redirect({ to: '/servers/$serverId', params: { serverId: server.id }, replace: true });
  },
  component: () => <Alone title="NoServers_Title" body="NoServers_Body" />,
});

const server = createRoute({
  getParentRoute: () => root,
  path: '/servers/$serverId',
  loader: ({ context, params }) => context.queries.ensureQueryData(serverQueries(params.serverId).details),
  pendingComponent: () => (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-10">
      <Skeleton className="h-12 w-80 max-w-full" />
      <Skeleton className="h-28" />
      <Skeleton className="h-56" />
    </div>
  ),
  errorComponent: ServerFailed,
  component: ServerPage,
});

function ServerPage() {
  const { serverId } = server.useParams();
  const { data: session } = useSuspenseQuery(sessionQuery);
  const loaded = server.useLoaderData();
  const { data: details = loaded } = useQuery(serverQueries(serverId).details);
  return (
    // A new server starts with a fresh page.
    <ServerProvider key={serverId} server={details} session={session}>
      <Shell />
    </ServerProvider>
  );
}

const home = createRoute({ getParentRoute: () => server, path: '/', component: HomePage });

const memberId = (value: unknown) => (/^\d{17,20}$/.test(String(value)) ? String(value) : undefined);

const date = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);

const events = createRoute({ getParentRoute: () => server, path: 'events', component: EventsPage });
const newEvent = createRoute({
  getParentRoute: () => server,
  path: 'events/new',
  validateSearch: (search: Record<string, unknown>): NewEventStart => ({
    date: date(search.date),
    from: Number(search.from) >= 0 && Number(search.from) < 1440 ? Math.floor(Number(search.from)) : undefined,
    groupId: typeof search.groupId === 'string' ? search.groupId : undefined,
  }),
  component: () => <NewEventPage start={newEvent.useSearch()} />,
});
const event = createRoute({
  getParentRoute: () => server,
  path: 'events/$eventId',
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({ date: date(search.date) }),
  component: () => {
    const { eventId } = event.useParams();
    return <EventPage key={eventId} eventId={eventId} date={event.useSearch().date} />;
  },
});
const votes = createRoute({
  getParentRoute: () => server,
  path: 'votes',
  validateSearch: (search: Record<string, unknown>): { start?: number } => ({ start: search.start ? 1 : undefined }),
  component: () => <VotesPage start={votes.useSearch().start === 1} />,
});
const groups = createRoute({
  getParentRoute: () => server,
  path: 'groups',
  validateSearch: (search: Record<string, unknown>): { view?: GroupView; new?: number } => ({
    view: groupViews.find((view) => view === search.view),
    new: search.new ? 1 : undefined,
  }),
  component: () => {
    const { view, new: starting } = groups.useSearch();
    return <GroupsPage view={view} starting={starting === 1} />;
  },
});
const group = createRoute({
  getParentRoute: () => server,
  path: 'groups/$groupId/{-$tab}',
  component: () => {
    const { groupId, tab } = group.useParams();
    return <GroupPage key={groupId} groupId={groupId} tab={tab} />;
  },
});
const settings = createRoute({ getParentRoute: () => server, path: 'settings', component: SettingsPage });
const sounds = createRoute({ getParentRoute: () => server, path: 'settings/sounds', component: SoundsPage });
const members = createRoute({ getParentRoute: () => server, path: 'settings/members', component: MemberChoicesPage });
const member = createRoute({
  getParentRoute: () => server,
  path: 'settings/members/$memberId',
  component: () => {
    const { memberId } = member.useParams();
    return <MemberPage key={memberId} memberId={memberId} />;
  },
});
const activity = createRoute({
  getParentRoute: () => server,
  path: 'activity/{-$tab}',
  component: () => <ActivityPage tab={activity.useParams().tab} />,
});
const membership = createRoute({
  getParentRoute: () => server,
  path: 'membership/{-$tab}',
  component: () => <MembershipPage tab={membership.useParams().tab} />,
});
const roles = createRoute({
  getParentRoute: () => server,
  path: 'roles/{-$tab}',
  // Links from a member open their rights at once.
  validateSearch: (search: Record<string, unknown>): { member?: string } => ({ member: memberId(search.member) }),
  component: () => <RolesPage tab={roles.useParams().tab} member={roles.useSearch().member} />,
});
const accountLinks = createRoute({
  getParentRoute: () => server,
  path: 'account-links',
  // Old links from Discord open it with both accounts chosen.
  validateSearch: (search: Record<string, unknown>): { primary?: string; alternate?: string } => ({
    primary: memberId(search.primary),
    alternate: memberId(search.alternate),
  }),
  component: () => <LinksPage {...accountLinks.useSearch()} />,
});
const logs = createRoute({ getParentRoute: () => server, path: 'logs', component: LogsPage });
const developer = createRoute({
  getParentRoute: () => server,
  path: 'developer/{-$tab}',
  component: () => <DeveloperPage tab={developer.useParams().tab} />,
});
const person = createRoute({
  getParentRoute: () => server,
  path: 'people/$memberId',
  component: () => {
    const { memberId } = person.useParams();
    // A name after /people is a tab of the page about everyone.
    return /^\d+$/.test(memberId) ? <ProfilePage key={memberId} memberId={memberId} /> : <MembersPage tab={memberId} />;
  },
});
const everyone = createRoute({
  getParentRoute: () => server,
  path: 'people',
  component: () => <MembersPage tab={undefined} />,
});
const leaderboard = createRoute({
  getParentRoute: () => server,
  path: 'leaderboard',
  validateSearch: (search: Record<string, unknown>): LeaderboardSearch => ({
    board: Object.hasOwn(boards, String(search.board)) ? (search.board as Board) : undefined,
    period: search.period === 'all' ? 'all' : undefined,
  }),
  component: () => <LeaderboardPage {...leaderboard.useSearch()} />,
});
const me = createRoute({
  getParentRoute: () => server,
  path: 'me/{-$tab}',
  component: () => <MyProfilePage tab={me.useParams().tab} />,
});
const approveAccount = createRoute({
  getParentRoute: () => server,
  path: 'me/accounts/approve/$requestId',
  validateSearch: (search: Record<string, unknown>): { t?: string } => ({
    t: search.t === undefined ? undefined : String(search.t),
  }),
  component: () => (
    <ApproveAccountPage requestId={approveAccount.useParams().requestId} token={approveAccount.useSearch().t ?? ''} />
  ),
});
const help = createRoute({
  getParentRoute: () => server,
  path: 'help/{-$tab}',
  component: () => <HelpPage tab={help.useParams().tab} />,
});
const myGames = createRoute({
  getParentRoute: () => server,
  path: 'my-games/{-$tab}',
  validateSearch: (search: Record<string, unknown>): { steam?: SteamOutcome } => ({
    steam: Object.hasOwn(steamOutcomes, String(search.steam)) ? (search.steam as SteamOutcome) : undefined,
  }),
  component: () => <MyGamesPage tab={myGames.useParams().tab} steam={myGames.useSearch().steam} />,
});
const inventory = createRoute({
  getParentRoute: () => server,
  path: 'inventory/{-$tab}',
  validateSearch: (search: Record<string, unknown>): ItemChoice => readChoice(search),
  component: () => <InventoryPage tab={inventory.useParams().tab} choice={inventory.useSearch()} />,
});
const calendar = createRoute({
  getParentRoute: () => server,
  path: 'calendar/{-$tab}',
  component: () => <CalendarPage tab={calendar.useParams().tab} />,
});
const streaks = createRoute({
  getParentRoute: () => server,
  path: 'streaks',
  component: StreaksPage,
});
const places = createRoute({
  getParentRoute: () => server,
  path: 'places/{-$place}',
  component: () => <PlacesPage open={places.useParams().place} />,
});
const parcels = createRoute({
  getParentRoute: () => server,
  path: 'parcels/{-$tab}',
  component: () => <ParcelsPage tab={parcels.useParams().tab} />,
});
const clips = createRoute({
  getParentRoute: () => server,
  path: 'clips/{-$tab}',
  validateSearch: (search: Record<string, unknown>): ClipChoice => readClipChoice(search),
  component: () => <ClipsPage tab={clips.useParams().tab} choice={clips.useSearch()} />,
});
const coins = createRoute({
  getParentRoute: () => server,
  path: 'coins/{-$tab}',
  component: () => <CoinsPage tab={coins.useParams().tab} />,
});
const soundpad = createRoute({ getParentRoute: () => server, path: 'soundpad', component: SoundpadPage });
const esports = createRoute({
  getParentRoute: () => server,
  path: 'esports/{-$game}/{-$tab}',
  validateSearch: (search: Record<string, unknown>): { team?: number } => ({
    team: Number.isSafeInteger(Number(search.team)) && Number(search.team) > 0 ? Number(search.team) : undefined,
  }),
  component: () => {
    const { game, tab } = esports.useParams();
    const chosen = esportsGames.find((item): item is EsportsGame => item === game) ?? 'cs2';
    return <EsportsPage game={chosen} tab={tab} team={esports.useSearch().team} />;
  },
});
const games = createRoute({
  getParentRoute: () => server,
  path: 'games/{-$game}/{-$tab}',
  validateSearch: (search: Record<string, unknown>): { map?: string } => ({
    map: typeof search.map === 'string' && /^[a-z0-9]{1,40}$/.test(search.map) ? search.map : undefined,
  }),
  component: () => {
    const { game, tab } = games.useParams();
    return <GamesPage game={game} tab={tab} map={games.useSearch().map} />;
  },
});
const news = createRoute({
  getParentRoute: () => server,
  path: 'news/{-$tab}',
  component: () => <NewsPage tab={news.useParams().tab} />,
});
const theirInventory = createRoute({
  getParentRoute: () => server,
  path: 'people/$memberId/inventory/{-$tab}',
  validateSearch: (search: Record<string, unknown>): ItemChoice => readChoice(search),
  component: () => {
    const { memberId, tab } = theirInventory.useParams();
    return <InventoryPage key={memberId} memberId={memberId} tab={tab} choice={theirInventory.useSearch()} />;
  },
});
const availability = createRoute({
  getParentRoute: () => server,
  path: 'availability',
  validateSearch: (search: Record<string, unknown>): { view?: 'everyone' } => ({
    view: search.view === 'everyone' ? 'everyone' : undefined,
  }),
  component: () => <AvailabilityPage view={availability.useSearch().view} />,
});

function Alone(message: ComponentProps<typeof Message>) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-3 p-6">
      <Message {...message} />
    </main>
  );
}

function NotFound() {
  const t = useText();
  return (
    <Alone
      code={404}
      title="NotFound_Title"
      body="NotFound_Body"
      action={<LinkButton href="/app">{t('BackHome')}</LinkButton>}
    />
  );
}

/** No such server, not a member of it, or a page that couldn't load. */
function ServerFailed({ error, reset }: ErrorComponentProps) {
  const t = useText();
  if (error instanceof ApiError && [400, 403, 404].includes(error.status))
    return (
      <Alone
        title="NoServer_Title"
        body="NoServer_Body"
        action={<LinkButton href="/">{t('SwitchServer')}</LinkButton>}
      />
    );
  return <Failed retry={reset} />;
}

function Failed({ retry }: { retry: () => void }) {
  const t = useText();
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-4 p-6">
      <p>{t('Error_Offline')}</p>
      <Button onClick={retry}>
        <Icon name="refresh" />
        {t('Error_Retry')}
      </Button>
    </main>
  );
}

export const createAppRouter = (queries: QueryClient) =>
  createRouter({
    routeTree: root.addChildren([
      start,
      oldPage,
      server.addChildren([
        home,
        events,
        newEvent,
        event,
        votes,
        availability,
        groups,
        group,
        settings,
        sounds,
        members,
        member,
        activity,
        membership,
        roles,
        accountLinks,
        logs,
        developer,
        person,
        everyone,
        leaderboard,
        me,
        approveAccount,
        help,
        myGames,
        inventory,
        calendar,
        places,
        streaks,
        parcels,
        clips,
        coins,
        soundpad,
        esports,
        games,
        news,
        theirInventory,
      ]),
    ]),
    basepath: '/app',
    context: { queries },
    defaultPreload: 'intent',
    // TanStack Query decides what is fresh.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
