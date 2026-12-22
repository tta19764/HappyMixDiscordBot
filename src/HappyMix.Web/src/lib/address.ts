const pages: Record<string, string> = { events: 'events', votes: 'votes', availability: 'availability' };

/** The sections of the old group page, by their #name, and the tabs they became. */
const groupTabs: Record<string, string> = {
  roster: 'members',
  members: 'members',
  games: 'games',
  events: 'plan',
  votes: 'plan',
  availability: 'plan',
  watchlist: 'watchlist',
  stats: 'stats',
  settings: 'settings',
};

const profileTabs: Record<string, string> = { watch: 'watchlist', links: 'accounts' };

/** Addresses of pages that moved to the new site, for links saved earlier: Discord messages, notices and pins. */
export function newAddress(href: string) {
  const group = /^\/groups\/(\d+)(?:\/(new|[0-9a-f-]{36}))?\/?(\?[^#]*)?(?:#([\w-]+))?$/.exec(href);
  if (group) {
    const [, server, id, search, hash = ''] = group;
    const list = `/app/servers/${server}/groups`;
    if (!id) return new URLSearchParams(search).get('filter') === 'all' ? `${list}?view=all` : list;
    if (id === 'new') return `${list}?new=1`;
    const tab = groupTabs[hash] ?? groupTabs[new URLSearchParams(search).get('tab') ?? ''];
    return `${list}/${id}${tab ? `/${tab}` : ''}`;
  }
  const person = /^\/(profile|links|members)\/(\d+)(?:\/(\w+))?\/?(?:[?#].*)?$/.exec(href);
  if (person) {
    const [, page, server, part] = person;
    if (page === 'links') return part ? href : `/app/servers/${server}/me/accounts`;
    if (page === 'members') return part && /^\d+$/.test(part) ? `/app/servers/${server}/people/${part}` : href;
    if (part && !profileTabs[part]) return href;
    return `/app/servers/${server}/me${part ? `/${profileTabs[part]}` : ''}`;
  }
  const match = /^\/(events|votes|availability)\/(\d+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/.exec(href);
  if (!match) return href;
  const [, page = '', server, rest = '', search = '', hash = ''] = match;
  if (page !== 'events' && rest) return href;
  return `/app/servers/${server}/${pages[page]}${rest}${page === 'votes' && hash === '#votes-server-new' ? '?start=1' : search}`;
}

/** A path and search of the new site's router, or nothing for other pages. */
export function routeOf(href: string) {
  const address = newAddress(href);
  if (address !== '/app' && !address.startsWith('/app/')) return undefined;
  const url = new URL(address, 'http://here');
  return { to: url.pathname.slice('/app'.length) || '/', search: Object.fromEntries(url.searchParams) };
}
