import { expect, test } from 'vitest';
import { newAddress, routeOf } from './address';

test('links to moved pages open in the new site', () => {
  expect(newAddress('/events/1/abc?date=2026-12-24')).toBe('/app/servers/1/events/abc?date=2026-12-24');
  expect(newAddress('/votes/1#votes-server-new')).toBe('/app/servers/1/votes?start=1');
  expect(newAddress('/availability/1#weekly')).toBe('/app/servers/1/availability');
  expect(newAddress('/notifications/1/event/abc')).toBe('/notifications/1/event/abc');
  expect(routeOf('/events/1/abc?date=2026-12-24')).toEqual({
    to: '/servers/1/events/abc',
    search: { date: '2026-12-24' },
  });
  expect(routeOf('/app')).toEqual({ to: '/', search: {} });
  expect(routeOf('/groups/1')).toBeUndefined();
});
