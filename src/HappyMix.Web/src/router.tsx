import type { QueryClient } from '@tanstack/react-query';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  type ErrorComponentProps,
  lazyRouteComponent,
  Outlet,
  type RouteComponent,
  redirect,
  useRouter,
} from '@tanstack/react-router';
import type { ComponentProps, ReactNode } from 'react';
import { ApiError } from './api/client';
import { serverQueries, serversQuery, sessionQuery } from './api/queries';
import { type ClipChoice, readChoice as readClipChoice } from './clips/choice';
import { Icon } from './components/Icon';
import { Button, LinkButton } from './components/ui';
import { type EsportsGame, esportsGames } from './esports/games';
import { type CardChoice, readCards } from './features/battlegrounds';
import { readSeason, type Season } from './features/seasons';
import { type SteamOutcome, steamOutcomes } from './games/steam';
import { type GroupView, groupViews } from './groups/rules';
import { HomePage } from './home/HomePage';
import { type ItemChoice, readChoice } from './inventory/filter';
import { routeOf } from './lib/address';
import { cn } from './lib/cn';
import { useText } from './lib/useText';
import type { NewEventStart } from './plan/NewEventPage';
import type { LeaderboardSearch } from './server/LeaderboardPage';
import { type Board, boards } from './server/ranking';
import { Message } from './shell/Message';
import { PageComing } from './shell/Scene';
import { ServerProvider } from './shell/ServerContext';
import { Shell } from './shell/Shell';

/** Each page is a file of its own: it comes when a link to it is touched, or once the first page stands (Shell). */
const ActivityPage = lazyRouteComponent(() => import('@/admin/ActivityPage'), 'ActivityPage');
const AnimePage = lazyRouteComponent(() => import('./anime/AnimePage'), 'AnimePage');
const ApproveAccountPage = lazyRouteComponent(() => import('./people/ApproveAccountPage'), 'ApproveAccountPage');
const AvailabilityPage = lazyRouteComponent(() => import('./plan/AvailabilityPage'), 'AvailabilityPage');
const CalendarPage = lazyRouteComponent(() => import('./calendar/CalendarPage'), 'CalendarPage');
const ClipsPage = lazyRouteComponent(() => import('./clips/ClipsPage'), 'ClipsPage');
const CoinsPage = lazyRouteComponent(() => import('./coins/CoinsPage'), 'CoinsPage');
const DeveloperPage = lazyRouteComponent(() => import('@/admin/DeveloperPage'), 'DeveloperPage');
const EsportsPage = lazyRouteComponent(() => import('./esports/EsportsPage'), 'EsportsPage');
const EventPage = lazyRouteComponent(() => import('./plan/EventPage'), 'EventPage');
const EventsPage = lazyRouteComponent(() => import('./plan/EventsPage'), 'EventsPage');
const GamesPage = lazyRouteComponent(() => import('./features/GamesPage'), 'GamesPage');
const GroupPage = lazyRouteComponent(() => import('./groups/GroupPage'), 'GroupPage');
const GroupsPage = lazyRouteComponent(() => import('./groups/GroupsPage'), 'GroupsPage');
const HelpPage = lazyRouteComponent(() => import('./shell/HelpPage'), 'HelpPage');
const InventoryPage = lazyRouteComponent(() => import('./inventory/InventoryPage'), 'InventoryPage');
const LeaderboardPage = lazyRouteComponent(() => import('./server/LeaderboardPage'), 'LeaderboardPage');
const LinksPage = lazyRouteComponent(() => import('@/admin/LinksPage'), 'LinksPage');
const LogsPage = lazyRouteComponent(() => import('@/admin/LogsPage'), 'LogsPage');
const MemberChoicesPage = lazyRouteComponent(() => import('@/settings/MembersPage'), 'MembersPage');
const MemberPage = lazyRouteComponent(() => import('@/admin/MemberPage'), 'MemberPage');
const MembersPage = lazyRouteComponent(() => import('./server/MembersPage'), 'MembersPage');
const MembershipPage = lazyRouteComponent(() => import('@/admin/MembershipPage'), 'MembershipPage');
const MyGamesPage = lazyRouteComponent(() => import('./games/MyGamesPage'), 'MyGamesPage');
const MyProfilePage = lazyRouteComponent(() => import('./people/ProfilePage'), 'MyProfilePage');
const NewEventPage = lazyRouteComponent(() => import('./plan/NewEventPage'), 'NewEventPage');
const NewsPage = lazyRouteComponent(() => import('./news/NewsPage'), 'NewsPage');
const ParcelsPage = lazyRouteComponent(() => import('./parcels/ParcelsPage'), 'ParcelsPage');
const PlacesPage = lazyRouteComponent(() => import('./places/PlacesPage'), 'PlacesPage');
const ProfilePage = lazyRouteComponent(() => import('./people/ProfilePage'), 'ProfilePage');
const RolesPage = lazyRouteComponent(() => import('@/admin/roles/RolesPage'), 'RolesPage');
const SettingsPage = lazyRouteComponent(() => import('@/settings/SettingsPage'), 'SettingsPage');
const SoundpadPage = lazyRouteComponent(() => import('./soundpad/SoundpadPage'), 'SoundpadPage');
const SoundsPage = lazyRouteComponent(() => import('@/settings/SoundsPage'), 'SoundsPage');
const StreaksPage = lazyRouteComponent(() => import('./streaks/StreaksPage'), 'StreaksPage');
const VotesPage = lazyRouteComponent(() => import('./plan/VotesPage'), 'VotesPage');

/** A page that takes something from its address; the files it needs load before it opens. */
const page = (needs: { preload?: () => Promise<void> | undefined }[], component: () => ReactNode) =>
  Object.assign(component, {
    preload: async () => void (await Promise.all(needs.map((part) => part.preload?.()))),
  }) as RouteComponent;

const root = createRootRouteWithContext<{ queries: QueryClient }>()({
  component: Outlet,
  // The session brings the antiforgery token that every change needs.
  beforeLoad: ({ context }) => context.queries.ensureQueryData(sessionQuery),
  notFoundComponent: NotFound,
  errorComponent: ({ error }) => <Failed error={error} alone />,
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
    <div className="mx-auto max-w-7xl p-4 md:p-10">
      <PageComing />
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
  component: page([NewEventPage], () => <NewEventPage start={newEvent.useSearch()} />),
});
const event = createRoute({
  getParentRoute: () => server,
  path: 'events/$eventId',
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({ date: date(search.date) }),
  component: page([EventPage], () => {
    const { eventId } = event.useParams();
    return <EventPage key={eventId} eventId={eventId} date={event.useSearch().date} />;
  }),
});
const votes = createRoute({
  getParentRoute: () => server,
  path: 'votes',
  validateSearch: (search: Record<string, unknown>): { start?: number } => ({ start: search.start ? 1 : undefined }),
  component: page([VotesPage], () => <VotesPage start={votes.useSearch().start === 1} />),
});
const groups = createRoute({
  getParentRoute: () => server,
  path: 'groups',
  validateSearch: (search: Record<string, unknown>): { view?: GroupView; new?: number } => ({
    view: groupViews.find((view) => view === search.view),
    new: search.new ? 1 : undefined,
  }),
  component: page([GroupsPage], () => {
    const { view, new: starting } = groups.useSearch();
    return <GroupsPage view={view} starting={starting === 1} />;
  }),
});
const group = createRoute({
  getParentRoute: () => server,
  path: 'groups/$groupId/{-$tab}',
  validateSearch: (search: Record<string, unknown>): { season?: Season } => ({ season: readSeason(search.season) }),
  component: page([GroupPage], () => {
    const { groupId, tab } = group.useParams();
    return <GroupPage key={groupId} groupId={groupId} tab={tab} season={group.useSearch().season} />;
  }),
});
const settings = createRoute({ getParentRoute: () => server, path: 'settings', component: SettingsPage });
const sounds = createRoute({ getParentRoute: () => server, path: 'settings/sounds', component: SoundsPage });
const members = createRoute({ getParentRoute: () => server, path: 'settings/members', component: MemberChoicesPage });
const member = createRoute({
  getParentRoute: () => server,
  path: 'settings/members/$memberId',
  component: page([MemberPage], () => {
    const { memberId } = member.useParams();
    return <MemberPage key={memberId} memberId={memberId} />;
  }),
});
const activity = createRoute({
  getParentRoute: () => server,
  path: 'activity/{-$tab}',
  component: page([ActivityPage], () => <ActivityPage tab={activity.useParams().tab} />),
});
const membership = createRoute({
  getParentRoute: () => server,
  path: 'membership/{-$tab}',
  component: page([MembershipPage], () => <MembershipPage tab={membership.useParams().tab} />),
});
const roles = createRoute({
  getParentRoute: () => server,
  path: 'roles/{-$tab}',
  // Links from a member open their rights at once.
  validateSearch: (search: Record<string, unknown>): { member?: string } => ({ member: memberId(search.member) }),
  component: page([RolesPage], () => <RolesPage tab={roles.useParams().tab} member={roles.useSearch().member} />),
});
const accountLinks = createRoute({
  getParentRoute: () => server,
  path: 'account-links',
  // Old links from Discord open it with both accounts chosen.
  validateSearch: (search: Record<string, unknown>): { primary?: string; alternate?: string } => ({
    primary: memberId(search.primary),
    alternate: memberId(search.alternate),
  }),
  component: page([LinksPage], () => <LinksPage {...accountLinks.useSearch()} />),
});
const logs = createRoute({ getParentRoute: () => server, path: 'logs', component: LogsPage });
const developer = createRoute({
  getParentRoute: () => server,
  path: 'developer/{-$tab}',
  component: page([DeveloperPage], () => <DeveloperPage tab={developer.useParams().tab} />),
});
const person = createRoute({
  getParentRoute: () => server,
  path: 'people/$memberId',
  component: page([ProfilePage, MembersPage], (): ReactNode => {
    const { memberId } = person.useParams();
    // A name after /people is a tab of the page about everyone.
    return /^\d+$/.test(memberId) ? <ProfilePage key={memberId} memberId={memberId} /> : <MembersPage tab={memberId} />;
  }),
});
const everyone = createRoute({
  getParentRoute: () => server,
  path: 'people',
  component: page([MembersPage], () => <MembersPage tab={undefined} />),
});
const leaderboard = createRoute({
  getParentRoute: () => server,
  path: 'leaderboard',
  validateSearch: (search: Record<string, unknown>): LeaderboardSearch => ({
    board: Object.hasOwn(boards, String(search.board)) ? (search.board as Board) : undefined,
    period: search.period === 'all' ? 'all' : undefined,
  }),
  component: page([LeaderboardPage], () => <LeaderboardPage {...leaderboard.useSearch()} />),
});
const me = createRoute({
  getParentRoute: () => server,
  path: 'me/{-$tab}',
  component: page([MyProfilePage], () => <MyProfilePage tab={me.useParams().tab} />),
});
const approveAccount = createRoute({
  getParentRoute: () => server,
  path: 'me/accounts/approve/$requestId',
  validateSearch: (search: Record<string, unknown>): { t?: string } => ({
    t: search.t === undefined ? undefined : String(search.t),
  }),
  component: page([ApproveAccountPage], () => (
    <ApproveAccountPage requestId={approveAccount.useParams().requestId} token={approveAccount.useSearch().t ?? ''} />
  )),
});
const help = createRoute({
  getParentRoute: () => server,
  path: 'help/{-$tab}',
  component: page([HelpPage], () => <HelpPage tab={help.useParams().tab} />),
});
const myGames = createRoute({
  getParentRoute: () => server,
  path: 'my-games/{-$tab}',
  validateSearch: (search: Record<string, unknown>): { steam?: SteamOutcome; season?: Season } => ({
    steam: Object.hasOwn(steamOutcomes, String(search.steam)) ? (search.steam as SteamOutcome) : undefined,
    season: readSeason(search.season),
  }),
  component: page([MyGamesPage], () => <MyGamesPage {...myGames.useSearch()} tab={myGames.useParams().tab} />),
});
const inventory = createRoute({
  getParentRoute: () => server,
  path: 'inventory/{-$tab}',
  validateSearch: (search: Record<string, unknown>): ItemChoice => readChoice(search),
  component: page([InventoryPage], () => (
    <InventoryPage tab={inventory.useParams().tab} choice={inventory.useSearch()} />
  )),
});
const calendar = createRoute({
  getParentRoute: () => server,
  path: 'calendar/{-$tab}',
  component: page([CalendarPage], () => <CalendarPage tab={calendar.useParams().tab} />),
});
const streaks = createRoute({
  getParentRoute: () => server,
  path: 'streaks',
  component: StreaksPage,
});
const places = createRoute({
  getParentRoute: () => server,
  path: 'places/{-$place}',
  component: page([PlacesPage], () => <PlacesPage open={places.useParams().place} />),
});
const parcels = createRoute({
  getParentRoute: () => server,
  path: 'parcels/{-$tab}',
  component: page([ParcelsPage], () => <ParcelsPage tab={parcels.useParams().tab} />),
});
const anime = createRoute({
  getParentRoute: () => server,
  path: 'anime/{-$tab}',
  component: page([AnimePage], () => <AnimePage tab={anime.useParams().tab} />),
});
const clips = createRoute({
  getParentRoute: () => server,
  path: 'clips/{-$tab}',
  validateSearch: (search: Record<string, unknown>): ClipChoice => readClipChoice(search),
  component: page([ClipsPage], () => <ClipsPage tab={clips.useParams().tab} choice={clips.useSearch()} />),
});
const coins = createRoute({
  getParentRoute: () => server,
  path: 'coins/{-$tab}',
  component: page([CoinsPage], () => <CoinsPage tab={coins.useParams().tab} />),
});
const soundpad = createRoute({ getParentRoute: () => server, path: 'soundpad', component: SoundpadPage });
const esports = createRoute({
  getParentRoute: () => server,
  path: 'esports/{-$game}/{-$tab}',
  validateSearch: (search: Record<string, unknown>): { team?: number } => ({
    team: Number.isSafeInteger(Number(search.team)) && Number(search.team) > 0 ? Number(search.team) : undefined,
  }),
  component: page([EsportsPage], () => {
    const { game, tab } = esports.useParams();
    const chosen = esportsGames.find((item): item is EsportsGame => item === game) ?? 'cs2';
    return <EsportsPage game={chosen} tab={tab} team={esports.useSearch().team} />;
  }),
});
const games = createRoute({
  getParentRoute: () => server,
  path: 'games/{-$game}/{-$tab}',
  validateSearch: (
    search: Record<string, unknown>,
  ): { map?: string; part?: string; spot?: string; season?: Season } & CardChoice => ({
    ...readCards(search),
    map: typeof search.map === 'string' && /^[a-z0-9-]{1,40}$/.test(search.map) ? search.map : undefined,
    part: typeof search.part === 'string' && /^[a-z-]{1,40}$/.test(search.part) ? search.part : undefined,
    spot: typeof search.spot === 'string' && search.spot.length <= 40 ? search.spot : undefined,
    season: readSeason(search.season),
  }),
  component: page([GamesPage], () => {
    const { game, tab } = games.useParams();
    const { map, part, spot, season, ...cards } = games.useSearch();
    return <GamesPage game={game} tab={tab} map={map} part={part} spot={spot} season={season} cards={cards} />;
  }),
});
const news = createRoute({
  getParentRoute: () => server,
  path: 'news/{-$tab}',
  component: page([NewsPage], () => <NewsPage tab={news.useParams().tab} />),
});
const theirInventory = createRoute({
  getParentRoute: () => server,
  path: 'people/$memberId/inventory/{-$tab}',
  validateSearch: (search: Record<string, unknown>): ItemChoice => readChoice(search),
  component: page([InventoryPage], () => {
    const { memberId, tab } = theirInventory.useParams();
    return <InventoryPage key={memberId} memberId={memberId} tab={tab} choice={theirInventory.useSearch()} />;
  }),
});
const availability = createRoute({
  getParentRoute: () => server,
  path: 'availability',
  validateSearch: (search: Record<string, unknown>): { view?: 'everyone' } => ({
    view: search.view === 'everyone' ? 'everyone' : undefined,
  }),
  component: page([AvailabilityPage], () => <AvailabilityPage view={availability.useSearch().view} />),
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
function ServerFailed({ error }: ErrorComponentProps) {
  const t = useText();
  if (error instanceof ApiError && [400, 403, 404].includes(error.status))
    return (
      <Alone
        title="NoServer_Title"
        body="NoServer_Body"
        action={<LinkButton href="/">{t('SwitchServer')}</LinkButton>}
      />
    );
  return <Failed error={error} alone />;
}

/** Whether HappyMix gave no answer: the connection is down or it is being restarted. */
const offline = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 502);

/** What went wrong and a way to try again. `alone`: there is no menu around it. */
function Failed({ error, alone }: { error: unknown; alone?: boolean }) {
  const t = useText();
  const router = useRouter();
  const Frame = alone ? 'main' : 'div';
  return (
    <Frame
      className={cn(
        'mx-auto grid max-w-md content-center justify-items-start gap-4',
        alone ? 'min-h-dvh p-6' : 'min-h-[60dvh]',
      )}
    >
      {offline(error) ? (
        <p>{t('Error_Offline')}</p>
      ) : error instanceof ApiError ? (
        <p>{error.message || t('Error_Block')}</p>
      ) : (
        <>
          <p>{t('Error_Page')}</p>
          <p className="max-w-full break-words text-small text-text-muted">{String(error)}</p>
        </>
      )}
      {/* Asks for the data again too; the error's own reset only draws the same answer once more. */}
      <Button onClick={() => void router.invalidate()}>
        <Icon name="refresh" />
        {t('Error_Retry')}
      </Button>
    </Frame>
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
        anime,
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
    // A page whose file is still on its way: its scene, where the page will stand.
    defaultPendingComponent: PageComing,
    defaultPendingMs: 200,
    // A page that breaks leaves the menu in place.
    defaultErrorComponent: ({ error }) => <Failed error={error} />,
    defaultPendingMinMs: 0,
    scrollRestoration: true,
  });

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
