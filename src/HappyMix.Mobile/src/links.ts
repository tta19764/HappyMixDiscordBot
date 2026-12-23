import type { Href } from 'expo-router';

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
};

/** Where a notice of the site leads in the app: /events/{server}/{event}, /app/servers/{server}/parcels and so on. */
export function readLink(url: string): Target {
  const [address = '', rest = ''] = (url.split('#')[0] ?? '').split('?');
  const date = new URLSearchParams(rest).get('date');
  const parts = address.split('/').filter(Boolean);
  const [area, serverId, id] =
    parts[0] === 'app' && parts[1] === 'servers' ? [parts[3], parts[2], parts[4]] : [parts[0], parts[1], parts[2]];
  if (!area || !serverId || !/^\d+$/.test(serverId)) return { serverId: null, screen: null };
  if (area === 'events' && id)
    return { serverId, screen: { pathname: '/event/[id]', params: date ? { id, date } : { id } } };
  if (area === 'groups' && id) return { serverId, screen: { pathname: '/group/[id]', params: { id } } };
  return { serverId, screen: areas[area] ?? null };
}
