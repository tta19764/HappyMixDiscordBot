import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { barPages } from '@/shell/bar';
import { areasFor, homeHref } from '@/shell/nav';
import { along, clear, mix } from '../src/color';
import { createFormat } from '../src/format';
import { readLink } from '../src/links';
import { pushKinds, withKind } from '../src/pushKinds';
import { readSite, toBase64Url } from '../src/site';
import { createText, pluralForm } from '../src/text';

describe('the site address', () => {
  it.each([
    ['happymix.example.com', 'https://happymix.example.com'],
    [' https://happymix.example.com/app/servers/1 ', 'https://happymix.example.com'],
    ['http://10.0.2.2:5190', 'http://10.0.2.2:5190'],
  ])('reads %s', (typed, site) => expect(readSite(typed)).toBe(site));

  it.each([
    '',
    'http://happymix.example.com',
    'ftp://happymix.example.com',
    'https://me:secret@example.com',
    'https://',
  ])('refuses %s', (typed) => expect(readSite(typed)).toBeNull());
});

it('writes base64 for addresses', () => expect(toBase64Url('a+b/c==')).toBe('a-b_c'));

describe('texts', () => {
  it('has the same plural forms as Intl', () => {
    for (const language of ['en', 'uk', 'ru'] as const) {
      const rules = new Intl.PluralRules(language);
      for (let count = 0; count <= 125; count++)
        expect([language, count, pluralForm(language, count)]).toEqual([language, count, rules.select(count)]);
    }
  });

  it('fills in values', () => {
    expect(createText('en')('Ev_GoingOf', 2, 5)).toBe('2 of 5 going');
    expect(createText('en').count('Next_PeopleGoing', 3)).toBe('3 going');
  });
});

it('shows days and times in the time zone of the server', () => {
  const format = createFormat(createText('en'), 'Europe/Kyiv');
  const now = new Date('2026-12-23T21:30:00Z');
  expect(format.time('2026-12-23T22:05:00Z')).toBe('00:05');
  expect(format.day('2026-12-23T22:05:00Z', now)).toBe('Tomorrow');
  expect(format.dateOf('2026-12-23T22:05:00Z')).toBe('2026-12-24');
  expect(format.hourNow(now)).toBe(23);
});

it('shows ranges, lengths and how long ago something was', () => {
  const format = createFormat(createText('en'), 'Europe/Kyiv');
  const now = new Date('2026-12-23T21:30:00Z');
  expect(format.range('2026-12-24', '2026-12-24')).toBe('24 Dec 2026');
  expect(format.range('2026-12-24', '2026-12-29')).toBe('24 Dec – 29 Dec 2026');
  expect(format.range('2026-12-24', '2027-01-03')).toBe('24 Dec 2026 – 3 Jan 2027');
  expect(format.month('2026-12-31')).toBe('December');
  expect(format.duration('2026-12-23T20:10:00Z', now)).toBe(format.span(80));
  expect(format.ago('2026-12-23T21:29:40Z', now)).toBe(createText('en')('Ago_Now'));
  expect(format.ago('2026-12-22T21:29:00Z', now)).toBe(createText('en')('Ago_Yesterday'));
  expect(format.hryvnias(868.56)).toBe('868.56 ₴');
  expect(format.price(1234.5, 'usd')).toBe('$1,234.50');
  expect(format.money(-1234.5, 'uah', true)).toBe('−₴1,235');
  expect([5, -20, 0].map(format.signed)).toEqual(['+5', '−20', '0']);
  expect([format.weekdayName('monday'), format.weekdayName('sunday', true)]).toEqual(['Monday', 'Sun']);
  expect(format.played(1234)).toBe(format.span(21 * 60));
});

it('blends colours as the site does', () => {
  expect(mix('#ffffff', '#000000', 0.4)).toBe('#666666');
  expect([-1, 0, 0.25, 0.5, 1, 2].map((at) => along(['#000000', '#ff0000', '#0000ff'], at))).toEqual([
    '#000000',
    '#000000',
    '#800000',
    '#ff0000',
    '#0000ff',
    '#0000ff',
  ]);
  expect(clear('#ffffff', 0.86)).toBe('#ffffffdb');
});

describe('where a notification leads', () => {
  const event = { pathname: '/event/[id]', params: { id: 'e1' } };
  it.each([
    ['/events/100/e1', event],
    ['/events/100/e1?date=2026-12-24', { ...event, params: { id: 'e1', date: '2026-12-24' } }],
    ['/votes/100#poll-7', '/votes'],
    ['/groups/100/g1', { pathname: '/group/[id]', params: { id: 'g1' } }],
    ['/app/servers/100/parcels/details', '/parcels'],
    ['/coins/100?tab=looks', '/looks'],
    ['/profile/100', '/me'],
    ['/profile/100/watch#watchlist', { pathname: '/me', params: { tab: 'watchlist' } }],
    ['/app/servers/100/places', '/places'],
    ['/app/servers/100/streaks', '/streaks'],
    ['/app/servers/100/places/7', { pathname: '/place/[id]', params: { id: '7' } }],
    ['/profile/100/links', { pathname: '/accounts', params: { tab: 'discord' } }],
    ['/app/servers/100/me/watchlist', { pathname: '/me', params: { tab: 'watchlist' } }],
    ['/app/servers/100/me/accounts/approve/7', null],
    ['/coins/100?tab=bets', { pathname: '/coins', params: { tab: 'bets' } }],
    ['/app/servers/100/coins', '/coins'],
    ['/app/servers/100/people/42', { pathname: '/person/[id]', params: { id: '42' } }],
    ['/app/servers/100/people/42/inventory/cs2', { pathname: '/inventory', params: { member: '42' } }],
    ['/inventory/100#alerts', { pathname: '/inventory', params: { tab: 'alerts' } }],
    ['/app/servers/100/inventory/accounts', { pathname: '/inventory', params: { tab: 'accounts' } }],
    ['/clips/100#clip-a%2Db', { pathname: '/clips', params: { clip: 'a-b' } }],
    ['/clips/100/favorites#clip-x1', { pathname: '/clips', params: { clip: 'x1' } }],
    ['/games/100', '/my-games'],
    ['/app/servers/100/my-games/accounts', '/accounts'],
    ['/app/servers/100/my-games/stats', { pathname: '/my-games', params: { tab: 'stats' } }],
    ['/app/servers/100/my-games/stats?season=9', { pathname: '/my-games', params: { tab: 'stats', season: '9' } }],
    [
      '/app/servers/100/groups/5/stats?season=all',
      { pathname: '/group/[id]', params: { id: '5', tab: 'stats', season: 'all' } },
    ],
    [
      '/app/servers/100/games/cs2/faceit?season=9',
      { pathname: '/games', params: { game: 'cs2', tab: 'faceit', season: '9' } },
    ],
    ['/app/servers/100/me/accounts', { pathname: '/accounts', params: { tab: 'discord' } }],
    ['/app/servers/100/groups/5/stats', { pathname: '/group/[id]', params: { id: '5', tab: 'stats' } }],
    ['/app/servers/100/groups/5/notifications', { pathname: '/group/[id]', params: { id: '5', tab: 'messages' } }],
    ['/app/servers/100/groups/5/settings', { pathname: '/group-settings', params: { id: '5' } }],
    ['/app/servers/100/news/games', { pathname: '/news', params: { tab: 'games' } }],
    ['/app/servers/100/people/birthdays', '/people'],
    ['/app/servers/100/esports/cs2/playoffs', { pathname: '/esports', params: { game: 'cs2', tab: 'playoffs' } }],
    ['/app/servers/100/anime', '/anime'],
    ['/app/servers/100/anime/next', { pathname: '/anime', params: { tab: 'next' } }],
    ['/app/servers/100/anime/announced', { pathname: '/anime', params: { tab: 'announced' } }],
    ['/app/servers/100/settings', '/settings'],
    ['/settings/100/soundpad', '/sounds'],
    ['/app/servers/100/settings/members/7', { pathname: '/member-record', params: { id: '7' } }],
    ['/newcomers/100', '/membership'],
    ['/app/servers/100/roles/order', { pathname: '/roles', params: { tab: 'order' } }],
    ['/app/servers/100/roles/advice', { pathname: '/roles', params: { tab: 'advice' } }],
    ['/app/servers/100/roles/people?member=7', { pathname: '/role-person', params: { id: '7' } }],
    [
      '/app/servers/100/games/cs2/lineups?map=mirage',
      { pathname: '/games', params: { game: 'cs2', tab: 'lineups', map: 'mirage' } },
    ],
    [
      '/app/servers/100/games/battlegrounds?tier=2&type=beast&lobby=true',
      { pathname: '/games', params: { game: 'battlegrounds', tier: '2', type: 'beast', lobby: 'true' } },
    ],
    ['/app/servers/100/games', '/games'],
    ['/app/servers/100/help/commands', { pathname: '/help', params: { tab: 'commands' } }],
    ['/events/100/new', '/new-event'],
    ['/votes/100#votes-server-new', '/new-vote'],
    ['/app/servers/100/groups?new=1', { pathname: '/groups', params: { new: '1' } }],
  ])('%s', (url, screen) => expect(readLink(url)).toEqual({ serverId: '100', screen }));

  it('has a screen for every page of the menu', () => {
    for (const { pages } of areasFor('100', true, true))
      for (const { href } of pages) if (href !== homeHref('100')) expect(readLink(href).screen, href).not.toBeNull();
  });

  it('can show every page of the menu in the bar', () => {
    // Read as text: the screens themselves need a phone.
    const screens = readFileSync(new URL('../src/PlaceInBar.tsx', import.meta.url), 'utf8');
    for (const { key } of barPages('100', areasFor('100', true, true)))
      expect(screens, key).toMatch(new RegExp(`^  '?${key}'?: `, 'm'));
  });

  it.each(['', 'https://example.com/1', '/info'])('leaves %s alone', (url) =>
    expect(readLink(url)).toEqual({ serverId: null, screen: null }),
  );
});

describe('what comes to the phone', () => {
  const choices = { kinds: pushKinds.map(({ kind }) => kind), repeats: false };
  it('turns one kind off and on', () => {
    const less = withKind(choices, 'votes', false);
    expect(less.kinds).toHaveLength(choices.kinds.length - 1);
    expect(less.kinds).not.toContain('votes');
    expect(withKind(withKind(less, 'votes', true), 'votes', true).kinds).toHaveLength(choices.kinds.length);
  });
});
