import type { RoleOrderCheck, RoleRow, RolesPage } from '@/api/generated';
import type { Text } from '@/lib/textKey';
import { ownRoles } from './model';

/** An order somebody is making: where it started and every step after that. */
export interface OrderDraft {
  base: string[];
  steps: string[][];
}

export const sameOrder = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((id, index) => id === other[index]);

/** The order on the server: every role but everybody's, highest first. */
export const orderOf = (page: RolesPage) => ownRoles(page).map(({ id }) => id);

/** The order as it would be saved. */
export const wantedOrder = (page: RolesPage, draft: OrderDraft | undefined) => draft?.steps.at(-1) ?? orderOf(page);

/** Puts a role where another one stands: above it when it comes from below, below it when it comes from above. */
export function placed(order: readonly string[], id: string, over: string) {
  const [from, to] = [order.indexOf(id), order.indexOf(over)];
  if (from < 0 || to < 0) return [...order];
  const next = order.filter((other) => other !== id);
  next.splice(to, 0, id);
  return next;
}

/** The draft after one more move. Nothing is left of it when the roles stand as they did. */
export function withMove(page: RolesPage, draft: OrderDraft | undefined, id: string, over: string) {
  const { base, steps } = draft ?? { base: orderOf(page), steps: [] };
  const now = steps.at(-1) ?? base;
  const next = placed(now, id, over);
  if (sameOrder(next, now)) return draft;
  return sameOrder(next, base) ? undefined : { base, steps: [...steps, next] };
}

export const withoutLastMove = ({ base, steps }: OrderDraft): OrderDraft | undefined =>
  steps.length > 1 ? { base, steps: steps.slice(0, -1) } : undefined;

/** Whether the roles changed on the server since the draft was begun. */
export const isStale = (page: RolesPage, draft: OrderDraft | undefined) =>
  !!draft && !sameOrder(draft.base, orderOf(page));

/** The roles in an order; only those with a group of their own in Discord's member list when asked. */
export function rolesIn(page: RolesPage, order: readonly string[], groupsOnly: boolean): RoleRow[] {
  const byId = new Map(page.roles.map((role) => [role.id, role]));
  return order.flatMap((id) => {
    const role = byId.get(id);
    return role && (!groupsOnly || role.hoisted) ? [role] : [];
  });
}

/** The page once an order is saved. */
export function reordered(page: RolesPage, order: readonly string[]): RolesPage {
  return { ...page, roles: [...rolesIn(page, order, false), ...page.roles.filter(({ id }) => id === page.everyoneId)] };
}

/** What is wrong with an order, in words, with the pairs of roles that can't change places. Nothing when it can be saved. */
export function orderTrouble(
  t: Text,
  page: RolesPage,
  check: RoleOrderCheck | undefined,
  nameOf: (role: RoleRow) => string,
) {
  if (!check || check.allowed) return undefined;
  const name = (id: string) => {
    const role = page.roles.find((item) => item.id === id);
    return role ? nameOf(role) : '';
  };
  return check.under
    ? { text: t('Role_Order_Under', name(check.under)), pairs: [], roles: new Set<string>() }
    : {
        text: t('Role_Order_Clash'),
        pairs: check.clashes.slice(0, 5).map(({ higher, lower }) => `${name(higher)} ↔ ${name(lower)}`),
        roles: new Set(check.clashes.flatMap(({ higher, lower }) => [higher, lower])),
      };
}
