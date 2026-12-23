import { useState } from 'react';
import { deleteRole, mergeRole, type RoleRow, type RolesPage, raiseLabel } from '@/api/generated';
import { Confirm } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note } from '../parts';
import { canFold, merged } from './model';
import { PersonSheet } from './PersonSheet';
import { type Dialog, Effect, touched, useRightNames } from './parts';
import { RoleSheet } from './RoleSheet';

/** Whatever is open over the page. It stays drawn while it closes. */
export function RoleDialogs({
  page,
  dialog,
  open,
  close,
  show,
}: {
  page: RolesPage;
  dialog: Dialog;
  open: boolean;
  close: () => void;
  show: (dialog: Dialog) => void;
}) {
  if (dialog.kind === 'person') {
    const member = page.people.find(({ userId }) => userId === dialog.userId);
    return member && <PersonSheet page={page} member={member} open={open} close={close} />;
  }
  if (dialog.kind === 'edit') return <RoleSheet page={page} {...dialog} open={open} close={close} show={show} />;
  if (dialog.kind === 'delete') return <Delete roles={dialog.roles} open={open} close={close} />;
  if (dialog.kind === 'raise') return <Raise {...dialog} open={open} close={close} />;
  return <Merge from={dialog.from} into={dialog.into} open={open} close={close} />;
}

function Delete({ roles, open, close }: { roles: RoleRow[]; open: boolean; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const names = useRightNames();
  const people = new Set(roles.flatMap((role) => role.people)).size;
  const rights = [...new Set(roles.flatMap((role) => role.extra))];
  const change = useChange({
    send: async () => {
      for (const { id } of roles) await deleteRole({ path: { guildId: server.id, roleId: id }, throwOnError: true });
    },
    done: () => t.count('Role_Deleted', roles.length),
    refresh: touched,
    after: close,
  });
  return (
    <Confirm
      open={open}
      close={close}
      title={roles.length === 1 ? t('Role_DeleteOne', roles[0]?.name ?? '') : t('Role_DeleteAll', roles.length)}
      action={t('Role_Delete')}
      busy={change.isPending}
      onConfirm={() => change.mutate()}
    >
      <p>{t('Role_DeleteBody')}</p>
      {roles.length > 1 && <p className="text-text">{format.list(roles.map(({ name }) => name))}</p>}
      <p>{people === 0 ? t('Role_NobodyHas') : t.count('Role_WillLose', people)}</p>
      {people > 0 && rights.length > 0 && <Note tone="warn">{t('Role_WithRights', names(rights))}</Note>}
      {roles.some((role) => role.channels > 0) && <Note tone="warn">{t('Role_ChannelRules')}</Note>}
    </Confirm>
  );
}

function Raise({ role, above, open, close }: { role: RoleRow; above: RoleRow; open: boolean; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const change = useChange({
    send: () => raiseLabel({ path: { guildId: server.id, roleId: role.id }, throwOnError: true }),
    done: 'Role_Raised',
    refresh: touched,
    after: close,
  });
  return (
    <Confirm
      open={open}
      close={close}
      title={t('Role_RaiseTitle', role.name, above.name)}
      action={t('Role_RaiseAction')}
      busy={change.isPending}
      onConfirm={() => change.mutate()}
    >
      <p>{t('Role_RaiseBody')}</p>
      <Note tone="warn">{t('Role_RaiseWarn')}</Note>
    </Confirm>
  );
}

function Merge({ from, into, open, close }: { from: RoleRow[]; into: RoleRow[]; open: boolean; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const names = useRightNames();
  const [target, setTarget] = useState(into[0]?.id ?? '');
  const kept = into.find(({ id }) => id === target);
  const rest = from.filter((role) => role.id !== target);
  const going = rest.filter(canFold);
  const change = useChange({
    send: async () => {
      for (const { id } of going)
        await mergeRole({ path: { guildId: server.id, roleId: id }, body: { into: target }, throwOnError: true });
    },
    done: 'Role_Merged',
    refresh: touched,
    after: close,
  });
  const effect = kept && merged(going, kept);
  return (
    <Confirm
      open={open}
      close={close}
      title={t('Role_MergeTitle')}
      action={t('Role_MergeAction')}
      busy={change.isPending}
      ready={!!kept && going.length > 0}
      onConfirm={() => change.mutate()}
    >
      <p>{t('Role_MergeBody')}</p>
      <Field label={t('Role_MergeInto')}>
        <select value={target} onChange={(event) => setTarget(event.target.value)} className={inputClass}>
          {into.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
      </Field>
      {effect && going.length > 0 && (
        <ul className="space-y-2 text-small">
          <Effect tone="live" label={t('Role_Goes')}>
            {format.list(going.map(({ name }) => name))}
          </Effect>
          <Effect tone="plain" label={t('Role_People')}>
            {t.count('Role_PeopleCount', effect.people.length)}
          </Effect>
          {effect.gain.length > 0 && (
            <Effect tone="good" label={t('Role_Gain')}>
              {names(effect.gain)}
            </Effect>
          )}
          {effect.lose.length > 0 && (
            <Effect tone="warn" label={t('Role_Lose')}>
              {names(effect.lose)}
            </Effect>
          )}
        </ul>
      )}
      {going.length < rest.length && (
        <Note>
          {t('Role_CantMerge', format.list(rest.filter((role) => !going.includes(role)).map(({ name }) => name)))}
        </Note>
      )}
    </Confirm>
  );
}
