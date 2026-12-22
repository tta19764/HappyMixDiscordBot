const pages: Record<string, string> = {
  events: 'events',
  votes: 'votes',
  availability: 'availability',
  leaderboard: 'leaderboard',
};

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

/** The sections of the old My games page. Its accounts were on the first screen, with one service open. */
const gamesTabs: Record<string, string> = {
  playing: 'play',
  accounts: 'accounts',
  steam: 'accounts',
  riot: 'accounts',
  stats: 'stats',
};

const profileTabs: Record<string, string> = { watch: 'watchlist', links: 'accounts' };

const inventoryTabs: Record<string, string> = {
  items: 'items',
  alerts: 'alerts',
  accounts: 'accounts',
  // What is read next is told beside the accounts.
  queue: 'accounts',
  board: 'board',
};

/** The lists of the old Clips. */
const clipViews: Record<string, string> = {
  '': '',
  '/favorites': '/favorites',
  '/mine': '/mine',
  '/mine/favorites': '/my-favorites',
};

/** The old Inventory, one's own or a member's, with its filters. */
function inventoryAddress(server: string, member: string | undefined, rest: string[], search: string, hash: string) {
  const [part = hash, game] = rest;
  const tab = inventoryTabs[part];
  const old = new URLSearchParams(search);
  const next = new URLSearchParams();
  let open = tab;
  if (tab === 'items') {
    const name = game === 'cs2' ? 'cs2' : game === 'dota2' || game === 'dota-2' ? 'dota2' : undefined;
    const show = old.get('show') ?? (old.has('hide') ? 'sellable' : null);
    open = name ?? tab;
    const tags = name ? old.getAll('t').join(',') : '';
    for (const [key, value] of [
      ['q', old.get('q')],
      ['show', show],
      ['min', old.get('min')],
      ['sort', old.get('sort')],
      ['tags', tags],
    ] as const)
      if (value) next.set(key, value);
  }
  const query = next.size > 0 ? `?${next}` : '';
  return `/app/servers/${server}/${member ? `people/${member}/` : ''}inventory${open ? `/${open}` : ''}${query}`;
}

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
    if (page === 'members') {
      if (part) return /^\d+$/.test(part) ? `/app/servers/${server}/people/${part}` : href;
      const tab = new URLSearchParams(/\?([^#]*)/.exec(href)?.[1]).get('tab');
      return `/app/servers/${server}/people${tab === 'availability' || tab === 'games' || tab === 'birthdays' ? `/${tab}` : ''}`;
    }
    if (part && !profileTabs[part]) return href;
    return `/app/servers/${server}/me${part ? `/${profileTabs[part]}` : ''}`;
  }
  const games = /^\/games\/(\d+)\/?(\?[^#]*)?(?:#([\w-]+))?$/.exec(href);
  if (games) {
    const [, server, search, hash = ''] = games;
    const tab = gamesTabs[hash] ?? (new URLSearchParams(search).has('platform') ? 'accounts' : undefined);
    return `/app/servers/${server}/my-games${tab ? `/${tab}` : ''}`;
  }
  const inventory = /^\/inventory\/(\d+)(?:\/(\d+))?((?:\/[\w-]+)*)\/?(\?[^#]*)?(?:#([\w-]+))?$/.exec(href);
  if (inventory) {
    const [, server = '', member, rest = '', search = '', hash = ''] = inventory;
    return inventoryAddress(server, member, rest.split('/').filter(Boolean), search, hash);
  }
  const clips = /^\/clips\/(\d+)((?:\/\w+)*)\/?(\?[^#]*)?(?:#clip-(.+))?$/.exec(href);
  if (clips) {
    const [, server = '', rest = '', search = '', clip] = clips;
    const view = clipViews[rest];
    if (view === undefined) return href;
    const old = new URLSearchParams(search);
    const next = new URLSearchParams();
    for (const [key, value] of [
      ['game', old.get('game')],
      ['by', old.get('sender')],
      ['from', old.get('from')],
      ['to', old.get('to')],
      ['oldest', old.get('sort') === 'oldest' ? '1' : null],
      ['clip', clip && decodeURIComponent(clip)],
    ] as const)
      if (value) next.set(key, value);
    return `/app/servers/${server}/clips${view}${next.size > 0 ? `?${next}` : ''}`;
  }
  const coins = /^\/coins\/(\d+)\/?(?:\?(?:.*&)?tab=(shop|looks|board|bets|penalties)\b.*|[?#].*)?$/.exec(href);
  if (coins) return `/app/servers/${coins[1]}/coins${coins[2] ? `/${coins[2]}` : ''}`;
  const esports = /^\/esports\/(\d+)(?:\/(cs2|dota-2))?\/?(\?[^#]*)?(?:#([\w-]+))?$/.exec(href);
  if (esports) {
    const [, server, game, search, hash] = esports;
    const team = new URLSearchParams(search).get('team');
    const tab = team && hash !== 'week' ? '/teams' : hash === 'bracket' ? '/playoffs' : '';
    return `/app/servers/${server}/esports${game || tab ? `/${game ?? 'cs2'}` : ''}${tab}${tab && team ? `?team=${team}` : ''}`;
  }
  const lineups = /^\/game-features\/(\d+)\/cs2\/(utility|positions)\/?(\?[^#]*)?(?:#.*)?$/.exec(href);
  if (lineups) {
    const [, server, page, search] = lineups;
    const map = new URLSearchParams(search).get('map')?.toLowerCase();
    return `/app/servers/${server}/games/cs2/${page === 'utility' ? 'lineups' : 'positions'}${map ? `?map=${encodeURIComponent(map)}` : ''}`;
  }
  const features =
    /^\/game-features\/(\d+)(?:\/(dota-2|cs2|league-of-legends|lol|phasmophobia))?\/?(?:\?[^#]*)?(?:#([\w-]+))?$/.exec(
      href,
    );
  if (features) {
    const [, server, game, hash] = features;
    const tab = hash && ['meta', 'mastery', 'ghosts', 'maps'].includes(hash) ? `/${hash}` : '';
    return `/app/servers/${server}/games${game ? `/${game === 'lol' ? 'league-of-legends' : game}${tab}` : ''}`;
  }
  const news = /^\/game-news\/(\d+)\/?(?:\?[^#]*)?(#.*)?$/.exec(href);
  if (news) return `/app/servers/${news[1]}/news${news[2] ? '/games' : ''}`;
  const notifications = /^\/notifications\/(\d+)\/(group|event)\/([0-9a-f-]{36})\/?(?:[?#].*)?$/.exec(href);
  if (notifications) {
    const [, server, scope, id] = notifications;
    return `/app/servers/${server}/${scope === 'group' ? `groups/${id}/notifications` : `events/${id}`}`;
  }
  const approve = /^\/links\/(\d+)\/approve\/([0-9a-f-]{36})\/?(\?[^#]*)?$/.exec(href);
  if (approve) return `/app/servers/${approve[1]}/me/accounts/approve/${approve[2]}${approve[3] ?? ''}`;
  const soundpad = /^\/soundpad\/(\d+)\/?(?:[?#].*)?$/.exec(href);
  if (soundpad) return `/app/servers/${soundpad[1]}/soundpad`;
  const match = /^\/(events|votes|availability|leaderboard)\/(\d+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/.exec(href);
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
