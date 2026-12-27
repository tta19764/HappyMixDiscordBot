import type { Href } from 'expo-router';
import { newAddress } from '@/lib/address';

export interface Target {
  serverId: string | null;
  /** The app's screen, or null when only the site has the page. */
  screen: Href | null;
}

const areas: Record<string, Href> = {
  events: '/events',
  votes: '/votes',
  groups: '/groups',
  parcels: '/parcels',
  calendar: '/calendar',
  places: '/places',
  streaks: '/streaks',
  availability: '/hours',
  people: '/people',
  leaderboard: '/leaderboard',
  coins: '/coins',
  esports: '/esports',
  anime: '/anime',
  soundpad: '/soundpad',
  clips: '/clips',
  news: '/news',
  games: '/games',
  'my-games': '/my-games',
  inventory: '/inventory',
  me: '/me',
  profile: '/me',
  settings: '/settings',
  activity: '/activity',
  membership: '/membership',
  roles: '/roles',
  'account-links': '/account-links',
  logs: '/logs',
  developer: '/developer',
  help: '/help',
};

/** Parts of an area that open at once. */
const tabs: Record<string, string[]> = {
  anime: ['week', 'next', 'announced'],
  coins: ['shop', 'bets', 'board', 'penalties'],
  news: ['games'],
  'my-games': ['play', 'stats'],
  clips: ['favorites', 'mine', 'my-favorites'],
  me: ['watchlist'],
  activity: ['members', 'channels', 'cleanup'],
  membership: ['regulars', 'members', 'guests'],
  roles: ['order', 'people', 'advice'],
  developer: ['queues', 'limits'],
  help: ['commands'],
  inventory: ['items', 'cs2', 'dota2', 'changes', 'alerts', 'board', 'accounts'],
};
const groupTabs = ['plan', 'members', 'games', 'stats', 'watchlist'];

const esports = (game: string, tab = ''): Href => ({
  pathname: '/esports',
  params: { game, ...(['playoffs', 'teams'].includes(tab) && { tab }) },
});

/** Where a notice of the site leads in the app: /events/{server}/{event}, /app/servers/{server}/parcels and so on. */
export function readLink(link: string): Target {
  const url = newAddress(link);
  const [page = '', hash = ''] = url.split('#');
  const [address = '', rest = ''] = page.split('?');
  const search = new URLSearchParams(rest);
  const date = search.get('date');
  const all = Object.fromEntries(search.entries());
  const asked = search.get('season');
  const season = asked && { season: asked };
  const parts = address.split('/').filter(Boolean);
  const [area, serverId, id] =
    parts[0] === 'app' && parts[1] === 'servers' ? [parts[3], parts[2], parts[4]] : [parts[0], parts[1], parts[2]];
  if (!area || !serverId || !/^\d+$/.test(serverId)) return { serverId: null, screen: null };
  if (area === 'events' && id === 'new') return { serverId, screen: '/new-event' };
  if (area === 'votes' && search.has('start')) return { serverId, screen: '/new-vote' };
  if (area === 'groups' && !id && search.has('new'))
    return { serverId, screen: { pathname: '/groups', params: { new: '1' } } };
  if (area === 'settings' && id === 'sounds') return { serverId, screen: '/sounds' };
  if (area === 'settings' && id === 'members')
    return {
      serverId,
      screen: parts[5] ? { pathname: '/member-record', params: { id: parts[5] } } : '/members-admin',
    };
  if (area === 'roles' && search.get('member'))
    return { serverId, screen: { pathname: '/role-person', params: { id: search.get('member') ?? '' } } };
  if (area === 'account-links') return { serverId, screen: { pathname: '/account-links', params: all } };
  if (area === 'games' && id)
    return {
      serverId,
      screen: { pathname: '/games', params: { game: id, ...(parts[5] && { tab: parts[5] }), ...all } },
    };
  if (area === 'places' && id) return { serverId, screen: { pathname: '/place/[id]', params: { id } } };
  if (area === 'events' && id)
    return { serverId, screen: { pathname: '/event/[id]', params: date ? { id, date } : { id } } };
  // Older links name the part after the #.
  const tab = search.get('tab') ?? (tabs[area]?.includes(hash) ? hash : parts.at(-1)) ?? '';
  if (area === 'groups' && id) {
    if (tab === 'settings') return { serverId, screen: { pathname: '/group-settings', params: { id } } };
    const part = tab === 'notifications' ? 'messages' : groupTabs.includes(tab) ? tab : undefined;
    return { serverId, screen: { pathname: '/group/[id]', params: { id, ...(part && { tab: part }), ...season } } };
  }
  // Someone approves a link between accounts in the other account's browser.
  if (parts.includes('approve')) return { serverId, screen: null };
  if ((area === 'me' && tab === 'accounts') || tab === 'links')
    return { serverId, screen: { pathname: '/accounts', params: { tab: 'discord' } } };
  if (area === 'my-games' && tab === 'accounts') return { serverId, screen: '/accounts' };
  if (area === 'esports' && id) return { serverId, screen: esports(id, parts.at(-1)) };
  if (area === 'coins' && tab === 'looks') return { serverId, screen: '/looks' };
  // The watch list has two names.
  if (area === 'profile' && tab === 'watch')
    return { serverId, screen: { pathname: '/me', params: { tab: 'watchlist' } } };
  const clip = search.get('clip') ?? /^clip-(.+)$/.exec(hash)?.[1];
  if (area === 'clips' && clip)
    return { serverId, screen: { pathname: '/clips', params: { clip: decodeURIComponent(clip) } } };
  if (area === 'people' && id && parts.includes('inventory'))
    return { serverId, screen: { pathname: '/inventory', params: { member: id } } };
  if (area === 'people' && id && /^\d+$/.test(id))
    return { serverId, screen: { pathname: '/person/[id]', params: { id } } };
  const screen = areas[area] ?? null;
  if (screen && tabs[area]?.includes(tab))
    return { serverId, screen: { pathname: screen, params: { tab, ...(area === 'my-games' && season) } } as Href };
  return { serverId, screen };
}
