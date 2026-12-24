import type { ReactNode } from 'react';
import { dismissRoleAdvice, type RoleAdvice, type RoleRow, type RolesPage, resetRole } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Bar, Button, Card, type Tone } from '@/components/ui';
import { Block } from '@/groups/parts';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Avatars, Empty, More, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note } from '../parts';
import { canFold, ownRoles, whoCan } from './model';
import { type Dialog, RoleButton, touched, useRightNames } from './parts';

const tones: Record<RoleAdvice['level'], Tone> = { risk: 'live', tidy: 'warn', info: 'plain' };

/** What could be tidier or safer, and the numbers behind it. */
export function Advice({ page, show }: { page: RolesPage; show: (dialog: Dialog) => void }) {
  const t = useText();
  const open = page.advice.filter((item) => !item.dismissed);
  const kept = page.advice.filter((item) => item.dismissed);
  const kinds = [...new Set(open.map(({ kind }) => kind))];
  return (
    <div className="space-y-5">
      <Numbers page={page} />
      {!page.complete && <Note tone="warn">{t('Role_Incomplete')}</Note>}
      {kinds.length === 0 && <Empty title={t('Role_AllGood')} body={t('Role_AllGoodBody')} />}
      {kinds.map((kind) => (
        <Kind key={kind} page={page} items={open.filter((item) => item.kind === kind)} show={show} />
      ))}
      <WhoCan page={page} />
      {kept.length > 0 && (
        <More label={t('Role_Kept', kept.length)}>
          <ul className="space-y-2">
            {kept.map((item) => (
              <Item key={item.key} page={page} item={item} show={show} />
            ))}
          </ul>
        </More>
      )}
    </div>
  );
}

function Numbers({ page }: { page: RolesPage }) {
  const t = useText();
  const { format } = useServer();
  const roles = ownRoles(page);
  const repeats = new Set(page.advice.filter(({ kind }) => kind === 'repeats').flatMap((item) => item.roles));
  const tiles: [TextKey, number][] = [
    ['Role_Count_all', roles.length],
    ['Role_Count_shown', roles.filter((role) => role.shown).length],
    ['Role_Count_admins', page.people.filter((person) => person.rights.includes('administrator')).length],
    ['Role_Count_empty', page.advice.filter(({ kind }) => kind === 'unused').length],
    ['Role_Count_repeats', repeats.size],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {tiles.map(([label, value]) => (
        <Card key={label} className="flex flex-col-reverse justify-end p-3.5">
          <dt className="text-small text-text-muted">{t(label)}</dt>
          <dd className="text-[1.375rem]/8 font-semibold">{format.number(value)}</dd>
        </Card>
      ))}
    </dl>
  );
}

function Kind({ page, items, show }: { page: RolesPage; items: RoleAdvice[]; show: (dialog: Dialog) => void }) {
  const t = useText();
  const [first] = items;
  if (!first) return null;
  const { kind, level } = first;
  const unused = kind === 'unused' ? items.flatMap((item) => rolesOf(page, item)).filter((role) => !role.block) : [];
  return (
    <Block
      title={t(`Advice_${kind}`)}
      aside={
        unused.length > 1 ? (
          <Button onClick={() => show({ kind: 'delete', roles: unused })}>
            <Icon name="bin" />
            {t('Role_DeleteAll', unused.length)}
          </Button>
        ) : (
          <Badge tone={tones[level]}>{t(`Advice_Level_${level}`)}</Badge>
        )
      }
    >
      <p className="-mt-1 mb-3 max-w-prose text-text-muted">{t(`Advice_${kind}Body`)}</p>
      <ul className="space-y-2">
        {items.map((item) => (
          <Item key={item.key} page={page} item={item} show={show} />
        ))}
      </ul>
    </Block>
  );
}

const rolesOf = (page: RolesPage, item: RoleAdvice) =>
  item.roles.flatMap((id) => page.roles.find((role) => role.id === id) ?? []);

function Item({ page, item, show }: { page: RolesPage; item: RoleAdvice; show: (dialog: Dialog) => void }) {
  const t = useText();
  const names = useRightNames();
  const roles = rolesOf(page, item);
  const { kind, reason, rights, people } = item;
  const facts = [
    reason && t(`Advice_By_${reason}`),
    rights.length > 0 && names(rights),
    people > 0 && kind !== 'outOfReach' && t.count('Role_PeopleCount', people),
  ].filter(Boolean);
  return (
    <li className="rounded-card border border-border bg-bg p-3">
      <div className="flex flex-wrap items-center gap-2">
        {roles.map((role) => (
          <RoleButton key={role.id} role={role} onClick={() => show({ kind: 'edit', role })} />
        ))}
      </div>
      {facts.length > 0 && <p className="mt-2 text-small text-text-muted wrap-anywhere">{facts.join(' · ')}</p>}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {!item.dismissed && <Fix kind={kind} roles={roles} show={show} />}
        <Keep item={item} />
      </div>
    </li>
  );
}

function Fix({
  kind,
  roles,
  show,
}: {
  kind: RoleAdvice['kind'];
  roles: RoleRow[];
  show: (dialog: Dialog) => void;
}): ReactNode {
  const t = useText();
  const [first] = roles;
  if (!first) return null;
  if (kind === 'repeats') {
    const into = roles.filter((role) => role.canGive);
    return (
      into.some((target) => roles.some((role) => role !== target && canFold(role))) && (
        <Button onClick={() => show({ kind: 'merge', from: roles, into })}>
          <Icon name="links" />
          {t('Role_MergeThese')}
        </Button>
      )
    );
  }
  if (kind === 'strays' || kind === 'labelRights')
    return !first.block && <Reset role={first} label={kind === 'labelRights'} />;
  if (kind === 'unused' || kind === 'empty')
    return (
      !first.block &&
      first.uses.length === 0 && (
        <Button onClick={() => show({ kind: 'delete', roles })}>
          <Icon name="bin" />
          {t('Role_Delete')}
        </Button>
      )
    );
  return (
    (kind === 'riskyEveryone' || kind === 'riskyRole') &&
    !first.block && (
      <Button onClick={() => show({ kind: 'edit', role: first })}>
        <Icon name="pencil" />
        {t('Role_EditRights')}
      </Button>
    )
  );
}

/** Brings the rights back to the set the role follows. For a label that set has none. */
function Reset({ role, label }: { role: RoleRow; label: boolean }) {
  const t = useText();
  const { server } = useServer();
  const change = useChange({
    send: () =>
      resetRole({
        path: { guildId: server.id, roleId: role.id },
        body: { set: label ? 'display' : null },
        throwOnError: true,
      }),
    done: label ? 'Role_RightsTaken' : 'Role_ResetDone',
    refresh: touched,
  });
  return (
    <Button busy={change.isPending} onClick={() => change.mutate()}>
      <Icon name="refresh" />
      {t(label ? 'Role_TakeRights' : 'Role_Reset')}
    </Button>
  );
}

function Keep({ item }: { item: RoleAdvice }) {
  const t = useText();
  const { server, queries } = useServer();
  const set = (dismissed: boolean) =>
    dismissRoleAdvice({ path: { guildId: server.id }, body: { key: item.key, dismissed }, throwOnError: true });
  const change = useChange({
    send: () => set(!item.dismissed),
    undo: () => () => set(item.dismissed),
    done: item.dismissed ? 'Role_BackAgain' : 'Role_WillKeep',
    refresh: [['roles']],
    show: (_, change) =>
      change(queries.roles, (page) => ({
        ...page,
        advice: page.advice.map((other) => (other.key === item.key ? { ...other, dismissed: !item.dismissed } : other)),
      })),
  });
  return (
    <Button variant="quiet" onClick={() => change.mutate()}>
      {t(item.dismissed ? 'Role_ShowAgain' : 'Role_Keep')}
    </Button>
  );
}

function WhoCan({ page }: { page: RolesPage }) {
  const t = useText();
  const { format } = useServer();
  const rows = whoCan(page);
  if (rows.length === 0) return null;
  return (
    <Block title={t('Role_WhoCan')}>
      <p className="-mt-1 mb-3 max-w-prose text-text-muted">{t('Role_WhoCanBody')}</p>
      <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
        {rows.map(({ key, people }) => (
          <li key={key} className="space-y-1.5">
            <span className="flex min-h-7 items-center gap-3 text-small">
              <span className="min-w-0 flex-1 font-medium">{t(`Right_${key}` as TextKey)}</span>
              <Avatars ids={people} max={4} />
              <span className="w-6 text-right text-text-muted">{format.number(people.length)}</span>
            </span>
            <Bar value={people.length / page.people.length} tone="info" />
          </li>
        ))}
      </ul>
    </Block>
  );
}
