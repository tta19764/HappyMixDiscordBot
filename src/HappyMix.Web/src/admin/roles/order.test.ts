import { expect, test } from 'vitest';
import type { RoleRow, RolesPage } from '@/api/generated';
import type { Text } from '@/lib/textKey';
import {
  isStale,
  orderOf,
  orderTrouble,
  placed,
  reordered,
  rolesIn,
  wantedOrder,
  withMove,
  withoutLastMove,
} from './order';

const page = (ids: string) =>
  ({
    everyoneId: 'all',
    roles: [...ids, 'all'].map((id) => ({ id, name: `Role ${id}`, hoisted: 'ac'.includes(id) }) as RoleRow),
  }) as RolesPage;
const t = ((key: string, ...values: unknown[]) => [key, ...values].join(' ')) as unknown as Text;

test('a role takes the place of the one it is put on', () => {
  expect(placed([...'abcd'], 'd', 'b').join('')).toBe('adbc');
  expect(placed([...'abcd'], 'a', 'c').join('')).toBe('bcad');
  expect(placed([...'abcd'], 'x', 'c').join('')).toBe('abcd');
});

test('moves are kept one by one until they are undone or lead back', () => {
  const now = page('abcd');
  const one = withMove(now, undefined, 'a', 'b');
  const two = withMove(now, one, 'd', 'c');
  expect(wantedOrder(now, two).join('')).toBe('badc');
  expect(withMove(now, two, 'd', 'd')).toBe(two);
  expect(wantedOrder(now, two && withoutLastMove(two)).join('')).toBe('bacd');
  expect(one && withoutLastMove(one)).toBeUndefined();
  expect(withMove(now, one, 'a', 'b')).toBeUndefined();
  // With only the groups shown, a role still passes the hidden ones on its way.
  expect(wantedOrder(now, withMove(now, undefined, 'c', 'a')).join('')).toBe('cabd');
});

test('a draft is old once the roles on the server stand differently', () => {
  const draft = withMove(page('abc'), undefined, 'a', 'b');
  expect(isStale(page('abc'), draft)).toBe(false);
  expect(isStale(page('acb'), draft)).toBe(true);
  expect(isStale(page('acb'), undefined)).toBe(false);
});

test('the list keeps the order, and the role of everybody stays last', () => {
  const now = page('abc');
  expect(rolesIn(now, [...'cxba'], false).map(({ id }) => id)).toEqual(['c', 'b', 'a']);
  expect(rolesIn(now, [...'cba'], true).map(({ id }) => id)).toEqual(['c', 'a']);
  const next = reordered(now, [...'cba']);
  expect(orderOf(next).join('')).toBe('cba');
  expect(next.roles.at(-1)?.id).toBe('all');
});

test('trouble names the roles in the way', () => {
  const now = page('ab');
  const name = (role: RoleRow) => role.name;
  expect(orderTrouble(t, now, undefined, name)).toBeUndefined();
  expect(orderTrouble(t, now, { allowed: true, clashes: [], under: null }, name)).toBeUndefined();
  const clash = orderTrouble(t, now, { allowed: false, clashes: [{ higher: 'a', lower: 'b' }], under: null }, name);
  expect(clash?.pairs).toEqual(['Role a ↔ Role b']);
  expect(clash?.roles.has('b')).toBe(true);
  const under = orderTrouble(t, now, { allowed: false, clashes: [], under: 'a' }, name);
  expect(under?.text).toBe('Role_Order_Under Role a');
});
