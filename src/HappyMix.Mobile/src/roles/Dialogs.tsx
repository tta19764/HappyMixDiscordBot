import { useState } from 'react';
import { View } from 'react-native';
import { canFold, merged } from '@/admin/roles/model';
import { deleteRole, mergeRole, type RoleRow, raiseLabel } from '@/api/generated';
import { useChange } from '../changes';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { Button, Sheet, Txt } from '../ui';
import { Effect, Note, touched, useRightNames } from './parts';

/** The questions over the page; one is open at a time. */
export type Dialog =
  | { kind: 'delete'; roles: RoleRow[] }
  | { kind: 'merge'; from: RoleRow[]; into: RoleRow[] }
  | { kind: 'raise'; role: RoleRow; above: RoleRow };

const list = (roles: RoleRow[]) => roles.map(({ name }) => name).join(', ');

export function RoleDialog({
  dialog,
  close,
  done = close,
}: {
  dialog: Dialog;
  close: () => void;
  /** After it is done, when that is more than closing. */
  done?: () => void;
}) {
  if (dialog.kind === 'delete') return <Delete roles={dialog.roles} close={close} done={done} />;
  if (dialog.kind === 'raise') return <Raise {...dialog} close={close} />;
  return <Merge from={dialog.from} into={dialog.into} close={close} done={done} />;
}

interface Closing {
  close: () => void;
  done: () => void;
}

function Delete({ roles, close, done }: { roles: RoleRow[] } & Closing) {
  const t = useText();
  const { server } = useServer();
  const names = useRightNames();
  const people = new Set(roles.flatMap((role) => role.people)).size;
  const rights = [...new Set(roles.flatMap((role) => role.extra))];
  const change = useChange({
    send: async () => {
      for (const { id } of roles) await deleteRole({ path: { guildId: server.id, roleId: id }, throwOnError: true });
    },
    done: () => t.count('Role_Deleted', roles.length),
    parts: touched,
    after: done,
  });
  return (
    <Sheet
      open
      close={close}
      title={roles.length === 1 ? t('Role_DeleteOne', roles[0]?.name ?? '') : t('Role_DeleteAll', roles.length)}
    >
      <Txt tone="muted">{t('Role_DeleteBody')}</Txt>
      {roles.length > 1 && <Txt>{list(roles)}</Txt>}
      <Txt tone="muted">{people === 0 ? t('Role_NobodyHas') : t.count('Role_WillLose', people)}</Txt>
      {people > 0 && rights.length > 0 && <Note tone="warn" text={t('Role_WithRights', names(rights))} />}
      {roles.some((role) => role.channels > 0) && <Note tone="warn" text={t('Role_ChannelRules')} />}
      <Button kind="danger" busy={change.isPending} onPress={() => change.mutate()}>
        {t('Role_Delete')}
      </Button>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Sheet>
  );
}

function Raise({ role, above, close }: { role: RoleRow; above: RoleRow; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const change = useChange({
    send: () => raiseLabel({ path: { guildId: server.id, roleId: role.id }, throwOnError: true }),
    done: () => t('Role_Raised'),
    parts: touched,
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Role_RaiseTitle', role.name, above.name)}>
      <Txt tone="muted">{t('Role_RaiseBody')}</Txt>
      <Note tone="warn" text={t('Role_RaiseWarn')} />
      <Button kind="danger" busy={change.isPending} onPress={() => change.mutate()}>
        {t('Role_RaiseAction')}
      </Button>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Sheet>
  );
}

function Merge({ from, into, close, done }: { from: RoleRow[]; into: RoleRow[] } & Closing) {
  const t = useText();
  const { server } = useServer();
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
    done: () => t('Role_Merged'),
    parts: touched,
    after: done,
  });
  const effect = kept && merged(going, kept);
  return (
    <Sheet open close={close} title={t('Role_MergeTitle')}>
      <Txt tone="muted">{t('Role_MergeBody')}</Txt>
      <Txt size="small" bold>
        {t('Role_MergeInto')}
      </Txt>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Role_MergeInto')}
          value={target}
          onChange={setTarget}
          options={into.map((role) => ({ value: role.id, label: role.name }))}
        />
      </View>
      {effect && going.length > 0 && (
        <>
          <Effect tone="bad" label={t('Role_Goes')}>
            {list(going)}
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
        </>
      )}
      {going.length < rest.length && (
        <Note text={t('Role_CantMerge', list(rest.filter((role) => !going.includes(role))))} />
      )}
      <Button
        kind="danger"
        busy={change.isPending}
        disabled={!kept || going.length === 0}
        onPress={() => change.mutate()}
      >
        {t('Role_MergeAction')}
      </Button>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Sheet>
  );
}
