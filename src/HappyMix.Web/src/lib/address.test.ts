import { expect, test } from 'vitest';
import { newAddress, routeOf } from './address';

test('old addresses of events, votes and hours open the new pages', () => {
  expect(newAddress('/events/1/abc?date=2026-12-24')).toBe('/app/servers/1/events/abc?date=2026-12-24');
  expect(newAddress('/votes/1#votes-server-new')).toBe('/app/servers/1/votes?start=1');
  expect(newAddress('/availability/1#weekly')).toBe('/app/servers/1/availability');
  expect(newAddress('/notifications/1/event/abc')).toBe('/notifications/1/event/abc');
  expect(routeOf('/events/1/abc?date=2026-12-24')).toEqual({
    to: '/servers/1/events/abc',
    search: { date: '2026-12-24' },
  });
  expect(routeOf('/app')).toEqual({ to: '/', search: {} });
  expect(routeOf('/info')).toBeUndefined();
});

test('old addresses of groups open the right tab', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  expect(newAddress('/groups/1')).toBe('/app/servers/1/groups');
  expect(newAddress('/groups/1?filter=all')).toBe('/app/servers/1/groups?view=all');
  expect(newAddress('/groups/1/new')).toBe('/app/servers/1/groups?new=1');
  expect(newAddress(`/groups/1/${id}`)).toBe(`/app/servers/1/groups/${id}`);
  expect(newAddress(`/groups/1/${id}#watchlist`)).toBe(`/app/servers/1/groups/${id}/watchlist`);
  expect(newAddress(`/groups/1/${id}?tab=roster#members`)).toBe(`/app/servers/1/groups/${id}/members`);
  expect(newAddress(`/groups/1/${id}/image?v=5`)).toBe(`/groups/1/${id}/image?v=5`);
});

test('old addresses of my games open the right tab', () => {
  expect(newAddress('/games/1')).toBe('/app/servers/1/my-games');
  expect(newAddress('/games/1?filter=want&sort=name')).toBe('/app/servers/1/my-games');
  expect(newAddress('/games/1#playing')).toBe('/app/servers/1/my-games/play');
  expect(newAddress('/games/1?platform=riot#accounts')).toBe('/app/servers/1/my-games/accounts');
  expect(newAddress('/games/1?platform=steam')).toBe('/app/servers/1/my-games/accounts');
  expect(newAddress('/games/1/steam/signin?app=true')).toBe('/games/1/steam/signin?app=true');
});

test('old addresses of the inventory keep the tab, the member and the filters', () => {
  expect(newAddress('/inventory/1')).toBe('/app/servers/1/inventory');
  expect(newAddress('/inventory/1#alerts')).toBe('/app/servers/1/inventory/alerts');
  expect(newAddress('/inventory/1#share')).toBe('/app/servers/1/inventory');
  expect(newAddress('/inventory/1/queue?mine=true')).toBe('/app/servers/1/inventory/accounts');
  expect(newAddress('/inventory/1/2/items/dota-2')).toBe('/app/servers/1/people/2/inventory/dota2');
  expect(routeOf('/inventory/1/items/cs2?q=red&hide=true&t=Type:Rifle&t=Rarity:Rare&page=3')).toEqual({
    to: '/servers/1/inventory/cs2',
    search: { q: 'red', show: 'sellable', tags: 'Type:Rifle,Rarity:Rare' },
  });
});

test('old addresses of profiles open the new pages', () => {
  expect(newAddress('/profile/1')).toBe('/app/servers/1/me');
  expect(newAddress('/profile/1#birthday')).toBe('/app/servers/1/me');
  expect(newAddress('/profile/1/watch#watchlist')).toBe('/app/servers/1/me/watchlist');
  expect(newAddress('/profile/1/links')).toBe('/app/servers/1/me/accounts');
  expect(newAddress('/links/1')).toBe('/app/servers/1/me/accounts');
  expect(newAddress('/links/1/approve/x?t=y')).toBe('/links/1/approve/x?t=y');
  expect(newAddress('/members/1/2')).toBe('/app/servers/1/people/2');
  expect(newAddress('/members/1')).toBe('/app/servers/1/people');
  expect(newAddress('/members/1?tab=birthdays')).toBe('/app/servers/1/people/birthdays');
  expect(newAddress('/members/1?tab=availability')).toBe('/app/servers/1/people/availability');
  expect(newAddress('/leaderboard/1?board=dota&period=all#lb-ranking')).toBe(
    '/app/servers/1/leaderboard?board=dota&period=all',
  );
});

test('old addresses of clips keep the list, the filters and the clip', () => {
  expect(newAddress('/clips/1')).toBe('/app/servers/1/clips');
  expect(newAddress('/clips/1#clip-aB_-9')).toBe('/app/servers/1/clips?clip=aB_-9');
  expect(newAddress('/clips/1/favorites#clip-x')).toBe('/app/servers/1/clips/favorites?clip=x');
  expect(newAddress('/clips/1/mine/favorites?game=dota-2&sender=5&sort=oldest')).toBe(
    '/app/servers/1/clips/my-favorites?game=dota-2&by=5&oldest=1',
  );
  expect(newAddress('/clips/1/x/delete')).toBe('/clips/1/x/delete');
});

test('the old soundpad opens the new one, its files stay', () => {
  expect(newAddress('/soundpad/1')).toBe('/app/servers/1/soundpad');
  expect(newAddress('/soundpad/1/sounds/2.ogg')).toBe('/soundpad/1/sounds/2.ogg');
});

test('the old coins open the same tab', () => {
  expect(newAddress('/coins/1')).toBe('/app/servers/1/coins');
  expect(newAddress('/coins/1?tab=shop')).toBe('/app/servers/1/coins/shop');
  expect(newAddress('/coins/1?tab=board&board=all')).toBe('/app/servers/1/coins/board');
  expect(newAddress('/coins/1?tab=overview')).toBe('/app/servers/1/coins');
});

test('old Esports and Game news links open the new pages', () => {
  expect(newAddress('/esports/1')).toBe('/app/servers/1/esports');
  expect(newAddress('/esports/1/dota-2#week')).toBe('/app/servers/1/esports/dota-2');
  expect(newAddress('/esports/1/cs2?team=3216')).toBe('/app/servers/1/esports/cs2/teams?team=3216');
  expect(newAddress('/esports/1/cs2?team=3216#bracket')).toBe('/app/servers/1/esports/cs2/teams?team=3216');
  expect(newAddress('/game-news/1')).toBe('/app/servers/1/news');
  expect(newAddress('/game-news/1#news-570')).toBe('/app/servers/1/news/games');
});

test('old game features open the same game', () => {
  expect(newAddress('/game-features/1')).toBe('/app/servers/1/games');
  expect(newAddress('/game-features/1/dota-2#meta')).toBe('/app/servers/1/games/dota-2/meta');
  expect(newAddress('/game-features/1/lol')).toBe('/app/servers/1/games/league-of-legends');
  expect(newAddress('/game-features/1/cs2/utility?map=mirage#library')).toBe(
    '/app/servers/1/games/cs2/lineups?map=mirage',
  );
  expect(newAddress('/game-features/1/cs2/positions')).toBe('/app/servers/1/games/cs2/positions');
  expect(newAddress('/game-features/1/phasmophobia#maps')).toBe('/app/servers/1/games/phasmophobia/maps');
});

test('opens the settings of an event or group and links to approve', () => {
  const id = '0a1b2c3d-0000-4000-8000-000000000001';
  expect(newAddress(`/notifications/1/group/${id}`)).toBe(`/app/servers/1/groups/${id}/notifications`);
  expect(newAddress(`/notifications/1/event/${id}`)).toBe(`/app/servers/1/events/${id}`);
  expect(newAddress(`/links/1/approve/${id}?t=a%2Bb`)).toBe(`/app/servers/1/me/accounts/approve/${id}?t=a%2Bb`);
});

test('old admin pages, Home and the guide open their new pages', () => {
  expect(newAddress('/home/1')).toBe('/app/servers/1');
  expect(newAddress('/activity/1?days=30')).toBe('/app/servers/1/activity');
  expect(newAddress('/newcomers/1#queue')).toBe('/app/servers/1/membership');
  expect(newAddress('/settings/1')).toBe('/app/servers/1/settings');
  expect(newAddress('/settings/1/soundpad')).toBe('/app/servers/1/settings/sounds');
  expect(newAddress('/settings/1/members/2')).toBe('/app/servers/1/settings/members/2');
  expect(newAddress('/links/1/admin')).toBe('/app/servers/1/account-links');
  expect(newAddress('/info?guildId=1#feature-events')).toBe('/app/servers/1/help');
  expect(newAddress('/settings/1/teams?q=navi')).toBe('/settings/1/teams?q=navi');
});

test('links of the bot about linked accounts open where they are managed', () => {
  expect(newAddress('/links/1/admin?primary=2&alternate=3')).toBe('/app/servers/1/account-links?primary=2&alternate=3');
  expect(newAddress('/links/1/unlink/3')).toBe('/app/servers/1/me/accounts');
});
