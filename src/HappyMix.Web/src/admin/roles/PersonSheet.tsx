import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type RightsPreview, type RolePerson, type RolesPage, setPersonRights, setPersonRoles } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { RoleDot } from '@/people/RoleChips';
import { Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note } from '../parts';
import { changes, sameSet, sources, strongRights, tickedRights, toggled } from './model';
import { Effect, Presets, RightsPicker, touched, useRightNames, useRoleName } from './parts';

type Mode = 'roles' | 'rights';

/** One member's access: either which roles they have, or exactly what they may do. */
export function PersonSheet({
  page,
  member,
  open,
  close,
}: {
  page: RolesPage;
  member: RolePerson;
  open: boolean;
  close: () => void;
}) {
  const t = useText();
  const { server, person } = useServer();
  const [mode, setMode] = useState<Mode>('roles');
  const [roles, setRoles] = useState(member.roles);
  const [before] = useState(() => tickedRights(page, member));
  const [rights, setRights] = useState(before);
  const moved = changes(member.roles, roles);
  const path = { guildId: server.id, memberId: member.userId };
  const shownRights = useDebounced(rights);
  const changed = !sameSet(rights, before);
  const preview = useQuery({
    ...useServer().queries.rightsPreview(member.userId, shownRights),
    enabled: mode === 'rights' && changed && !member.owner,
  });
  const save = useChange({
    send: async (): Promise<unknown> =>
      mode === 'roles'
        ? setPersonRoles({ path, body: moved, throwOnError: true })
        : setPersonRights({ path, body: { rights }, throwOnError: true }),
    done: 'Role_AccessSaved',
    refresh: touched,
    after: close,
  });
  const ready =
    mode === 'roles'
      ? moved.add.length + moved.remove.length > 0
      : // What is saved is always what the preview says.
        changed &&
        preview.isSuccess &&
        !preview.isPlaceholderData &&
        shownRights === rights &&
        preview.data.lacking.length === 0;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={person(member.userId).name}
      description={t(mode === 'roles' ? 'Role_PersonRoles' : 'Role_PersonRights')}
      footer={
        <div className="flex gap-2">
          <Button
            variant="primary"
            busy={save.isPending}
            disabled={!ready}
            onClick={() => save.mutate()}
            className="flex-1"
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <Segments
        label={t('Role_Access')}
        value={mode}
        options={[
          { value: 'roles', label: t('Role_Tab_Roles') },
          { value: 'rights', label: t('Role_Rights') },
        ]}
        onChange={setMode}
        fill
        className="mb-4"
      />
      {mode === 'roles' ? (
        <RoleList page={page} member={member} value={roles} onChange={setRoles} />
      ) : member.owner ? (
        <Note>{t('Role_OwnerHas')}</Note>
      ) : (
        <Rights page={page} member={member} value={rights} onChange={setRights}>
          {changed &&
            (preview.data ? (
              <Outcome page={page} old={preview.isPlaceholderData || shownRights !== rights} {...preview.data} />
            ) : preview.isError ? (
              <Note tone="warn">{preview.error.message}</Note>
            ) : (
              <Skeleton className="h-20" />
            ))}
        </Rights>
      )}
    </Sheet>
  );
}

function RoleList({
  page,
  member,
  value,
  onChange,
}: {
  page: RolesPage;
  member: RolePerson;
  value: string[];
  onChange: (roles: string[]) => void;
}) {
  const t = useText();
  const strong = strongRights(page);
  const listed = page.roles.filter(
    (role) =>
      role.id !== page.everyoneId &&
      (member.roles.includes(role.id) || (role.canGive && role.kind !== 'separator' && role.kind !== 'personal')),
  );
  return (
    <ul className="space-y-0.5">
      {listed.map((role) => {
        const reason = member.rented.includes(role.id)
          ? t('Role_Rented')
          : role.canGive
            ? undefined
            : t(role.block ? `Role_Block_${role.block}` : role.kind === 'group' ? 'Role_ByGroup' : 'Role_NotGiven');
        return (
          <li key={role.id}>
            <label
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-control px-2 py-1.5',
                reason ? 'text-text-muted' : 'cursor-pointer hover:bg-hover',
              )}
            >
              <input
                type="checkbox"
                className="size-4.5 shrink-0 accent-brand"
                checked={value.includes(role.id)}
                disabled={!!reason}
                onChange={() => onChange(toggled(value, role.id))}
              />
              <RoleDot color={role.color} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{role.name}</span>
                {reason && <span className="block text-caption text-text-subtle">{reason}</span>}
              </span>
              {role.extra.some((right) => strong.has(right)) && <Badge tone="warn">{t('Role_Strong')}</Badge>}
            </label>
          </li>
        );
      })}
    </ul>
  );
}

function Rights({
  page,
  member,
  value,
  onChange,
  children,
}: {
  page: RolesPage;
  member: RolePerson;
  value: string[];
  onChange: (rights: string[]) => void;
  children: React.ReactNode;
}) {
  const t = useText();
  const { format } = useServer();
  const roleName = useRoleName();
  const given = sources(page, member);
  const everyone = page.roles.find((role) => role.id === page.everyoneId)?.rights ?? [];
  return (
    <div className="space-y-4">
      {children}
      <Presets page={page} value={value} base={everyone} onChoose={onChange} />
      <RightsPicker
        page={page}
        value={value}
        onChange={onChange}
        aside={(right) => {
          const roles = given.get(right);
          return roles && t('Role_From', format.list(roles.map(roleName)));
        }}
        off={(right) =>
          everyone.includes(right)
            ? t('Role_EveryoneHas')
            : !page.canGrant.includes(right) && !value.includes(right)
              ? t('Role_BotLacks')
              : undefined
        }
      />
    </div>
  );
}

/** What saving does, since Discord gives rights only through roles. */
function Outcome({
  page,
  old,
  remove,
  add,
  own,
  original,
  makes,
  shares,
  stuck,
  lacking,
  closed,
}: { page: RolesPage; old: boolean } & RightsPreview) {
  const t = useText();
  const { format } = useServer();
  const names = useRightNames();
  const role = (id: string | null) => page.roles.find((item) => item.id === id);
  const roles = (ids: string[]) => format.list(ids.map((id) => role(id)?.name ?? id));
  const base = role(original);
  const less = base?.extra.filter((right) => !own.includes(right)) ?? [];
  return (
    <section
      aria-label={t('Role_Outcome')}
      aria-live="polite"
      className={cn('rounded-card border border-border bg-bg p-3 text-small', old && 'opacity-50')}
    >
      <h3 className="mb-2 font-medium">{t('Role_Outcome')}</h3>
      <ul className="space-y-2">
        {remove.length > 0 && (
          <Effect tone="warn" label={t('Role_Loses')}>
            {roles(remove)}
          </Effect>
        )}
        {add.length > 0 && (
          <Effect tone="good" label={t('Role_Gets')}>
            {roles(add)}
          </Effect>
        )}
        {(own.length > 0 || base) && (
          <Effect tone="good" label={t(base ? 'Role_Gets' : 'Role_OwnRole')}>
            {base ? t('Role_GetsCopy', base.name, names(less)) : names(own)}
            {(makes || shares) && (
              <span className="block text-text-subtle">{t(makes ? 'Role_CopyMade' : 'Role_CopyShared')}</span>
            )}
          </Effect>
        )}
        {stuck.length > 0 && (
          <Effect tone="info" label={t('Role_Stays')}>
            {names(stuck)}
          </Effect>
        )}
        {lacking.length > 0 && (
          <Effect tone="live" label={t('Role_CantGive')}>
            {names(lacking)}
          </Effect>
        )}
        {closed.length > 0 && <li className="text-text-muted">{t('Role_Closes', roles(closed))}</li>}
        {remove.length + add.length + own.length + stuck.length + lacking.length === 0 && !base && (
          <li>{t('Role_OwnRoleGoes')}</li>
        )}
      </ul>
    </section>
  );
}
