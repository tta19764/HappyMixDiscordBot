import { expect, test } from 'vitest';
import type { RolePerson, RoleRow, RolesPage } from '@/api/generated';
import {
  astray,
  canFold,
  changes,
  follows,
  forSale,
  inView,
  merged,
  sources,
  strongRights,
  tickedRights,
  whoCan,
} from './model';

const role = (id: string, extra: string[], rest: Partial<RoleRow> = {}): RoleRow => ({
  id,
  name: id,
  color: null,
  hoisted: false,
  mentionable: false,
  kind: 'display',
  rights: extra,
  extra,
  people: ['1'],
  channels: 0,
  uses: [],
  shown: true,
  choice: 'auto',
  block: null,
  canGive: true,
  original: null,
  label: false,
  look: null,
  lookChoice: null,
  set: null,
  strays: false,
  above: null,
  lock: null,
  ...rest,
});
const person = (userId: string, roles: string[], rights: string[], owner = false): RolePerson => ({
  userId,
  owner,
  roles,
  badges: [],
  rights,
  rented: [],
});
const page: RolesPage = {
  canManage: true,
  complete: true,
  everyoneId: '0',
  canGrant: [],
  catalog: [
    { key: 'administrator', bit: 3, group: 'server', strong: true },
    { key: 'kickMembers', bit: 1, group: 'moderation', strong: true },
    { key: 'speak', bit: 21, group: 'voice', strong: false },
  ],
  roles: [
    role('admin', ['administrator']),
    role('mod', ['kickMembers']),
    role('0', [], { rights: ['speak'], kind: 'everyone' }),
  ],
  people: [
    person('1', ['admin', 'mod'], ['administrator', 'kickMembers', 'speak']),
    person('2', [], ['speak']),
    person('3', [], ['administrator', 'kickMembers', 'speak'], true),
  ],
  advice: [],
  presets: [],
  looks: [],
};
const [first, second] = page.people as [RolePerson, RolePerson];

test('each right names the roles it comes from', () => {
  const given = sources(page, first);
  expect(given.get('kickMembers')?.map(({ id }) => id)).toEqual(['mod']);
  expect(given.get('speak')?.map(({ id }) => id)).toEqual(['0']);
  expect(tickedRights(page, second)).toEqual(['speak']);
});

test('the owner is left out of who can do what', () => {
  expect(whoCan(page)).toEqual([
    { key: 'administrator', people: ['1'] },
    { key: 'kickMembers', people: ['1'] },
  ]);
});

test('merging tells what people get and lose', () => {
  const into = role('b', ['speak', 'stream']);
  expect(merged([role('a', ['kickMembers', 'speak']), role('c', [], { people: ['1', '2'] })], into)).toEqual({
    people: ['1', '2'],
    gain: ['speak', 'stream'],
    lose: ['kickMembers'],
  });
  expect(canFold(role('a', [], { channels: 1 }))).toBe(false);
  expect(canFold(role('a', [], { uses: [{ kind: 'shop', name: null }] }))).toBe(false);
});

test('views and changes', () => {
  const strong = strongRights(page);
  expect(page.roles.filter((item) => inView(item, 'strong', strong)).map(({ id }) => id)).toEqual(['admin', 'mod']);
  expect(inView(role('a', [], { people: [], kind: 'separator' }), 'unused', strong)).toBe(false);
  expect(changes(['1', '2'], ['2', '3'])).toEqual({ add: ['3'], remove: ['1'] });
});

test('roles of groups and news are neither given by hand nor sold', () => {
  const kinds = ['display', 'group', 'news', 'job', 'alerts', 'separator', 'personal'] as const;
  const roles = kinds.map((kind) => role(kind, [], { kind }));
  expect(roles.filter(follows).map(({ id }) => id)).toEqual(['group', 'news', 'job']);
  expect(roles.filter(forSale).map(({ id }) => id)).toEqual(['display']);
  expect(forSale(role('mod', ['kickMembers']))).toBe(false);
});

test('a role is compared with its set, whatever everybody has', () => {
  expect(astray(['speak', 'ban'], ['kick'], ['speak'])).toEqual({ more: ['ban'], less: ['kick'] });
  expect(astray(['speak', 'kick'], ['kick'], ['speak'])).toEqual({ more: [], less: [] });
});
