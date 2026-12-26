import type { CrewJob, RightGroup, RolePerson, RoleRow, RolesPage, RoleUse } from '@/api/generated';
import type { Text } from '@/lib/textKey';

export const rightGroups: RightGroup[] = ['server', 'moderation', 'text', 'voice'];

export const views = ['all', 'shown', 'strong', 'unused'] as const;
export type RoleView = (typeof views)[number];

export const strongRights = (page: RolesPage) =>
  new Set(page.catalog.filter((right) => right.strong).map(({ key }) => key));

/** Every role except the one everybody has. */
export const ownRoles = (page: RolesPage) => page.roles.filter((role) => role.id !== page.everyoneId);

/** Roles that follow a group, game news or a job in Barotrauma: people get and lose them there, so lists for giving roles leave them out. */
export const follows = (role: RoleRow) => ['group', 'news', 'job'].includes(role.kind);

/** What HappyMix uses a role for, with the group, game or job it belongs to. */
export const usedFor = (t: Text, { kind, name }: RoleUse) => {
  const what = t(`Role_Use_${kind}`);
  return name ? `${what} (${kind === 'job' ? t(`Baro_Job_${name as CrewJob}`) : name})` : what;
};

/** Whether the shop can offer it: a role that decorates and does nothing else. */
export const forSale = (role: RoleRow) =>
  role.extra.length === 0 && !follows(role) && !['alerts', 'separator', 'personal'].includes(role.kind);

export function inView(role: RoleRow, view: RoleView, strong: Set<string>) {
  switch (view) {
    case 'shown':
      return role.shown;
    case 'strong':
      return role.extra.some((right) => strong.has(right));
    case 'unused':
      return role.people.length === 0 && role.kind !== 'separator' && role.kind !== 'app';
    default:
      return true;
  }
}

export const sameSet = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((item) => other.includes(item));

export const toggled = (list: readonly string[], item: string) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

/** How a role's rights differ from those of a set. What everybody has makes no difference. */
export function astray(rights: readonly string[], set: readonly string[], everyone: readonly string[]) {
  const beyond = (list: readonly string[], other: readonly string[]) =>
    list.filter((right) => !other.includes(right) && !everyone.includes(right));
  return { more: beyond(rights, set), less: beyond(set, rights) };
}

/** What changed between two lists. */
export const changes = (before: readonly string[], now: readonly string[]) => ({
  add: now.filter((id) => !before.includes(id)),
  remove: before.filter((id) => !now.includes(id)),
});

/** Which of someone's roles give each right. The role of everybody comes first when it does. */
export function sources(page: RolesPage, person: RolePerson) {
  const given = new Map<string, RoleRow[]>();
  for (const role of page.roles.toReversed()) {
    if (role.id !== page.everyoneId && !person.roles.includes(role.id)) continue;
    for (const right of role.rights) given.set(right, [...(given.get(right) ?? []), role]);
  }
  return given;
}

/** The rights ticked in someone's roles. Administrator stays one tick here and doesn't tick the others. */
export const tickedRights = (page: RolesPage, person: RolePerson) => {
  const given = sources(page, person);
  return page.catalog.map(({ key }) => key).filter((key) => given.has(key));
};

/** Whether a role can be folded into another one: nothing but its people depends on it. */
export const canFold = (role: RoleRow) => role.canGive && role.uses.length === 0 && role.channels === 0;

/** What the people of the roles get and lose when they have another one instead. */
export function merged(from: RoleRow[], into: RoleRow) {
  const before = new Set(from.flatMap((role) => role.extra));
  return {
    people: [...new Set(from.flatMap((role) => role.people))],
    gain: into.extra.filter((right) => !from.every((role) => role.extra.includes(right))),
    lose: [...before].filter((right) => !into.extra.includes(right)),
  };
}

/** The strong rights somebody has, with who has them, the owner aside. */
export function whoCan(page: RolesPage) {
  return page.catalog
    .filter((right) => right.strong)
    .map(({ key }) => ({
      key,
      people: page.people.filter((person) => !person.owner && person.rights.includes(key)).map(({ userId }) => userId),
    }))
    .filter(({ people }) => people.length > 0);
}
