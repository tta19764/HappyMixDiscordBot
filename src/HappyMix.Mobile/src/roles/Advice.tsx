import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { canFold, ownRoles, whoCan } from '@/admin/roles/model';
import { dismissRoleAdvice, type RoleAdvice, type RoleRow, type RolesPage, resetRole } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Avatars, Badge, Bar, Button, Card, Empty, Section, type Tone, Txt } from '../ui';
import { type Dialog, RoleDialog } from './Dialogs';
import { Fold, Note, RoleButton, touched, useRightNames } from './parts';

const tones: Record<RoleAdvice['level'], Tone> = { risk: 'bad', tidy: 'warn', info: 'plain' };
type Show = (dialog: Dialog) => void;

const edit = (role: RoleRow) => router.push({ pathname: '/role', params: { id: role.id } });

/** What could be tidier or safer, and the numbers behind it. */
export function Advice({ page }: { page: RolesPage }) {
  const t = useText();
  const [dialog, setDialog] = useState<Dialog>();
  const open = page.advice.filter((item) => !item.dismissed);
  const kept = page.advice.filter((item) => item.dismissed);
  const kinds = [...new Set(open.map(({ kind }) => kind))];
  return (
    <>
      <Numbers page={page} />
      {!page.complete && <Note tone="warn" text={t('Role_Incomplete')} />}
      {kinds.length === 0 && <Empty title={t('Role_AllGood')} body={t('Role_AllGoodBody')} />}
      {kinds.map((kind) => (
        <Kind key={kind} page={page} items={open.filter((item) => item.kind === kind)} show={setDialog} />
      ))}
      <WhoCan page={page} />
      {kept.length > 0 && (
        <Fold title={t('Role_Kept', kept.length)}>
          {kept.map((item) => (
            <Item key={item.key} page={page} item={item} show={setDialog} />
          ))}
        </Fold>
      )}
      {dialog && <RoleDialog dialog={dialog} close={() => setDialog(undefined)} />}
    </>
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
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {tiles.map(([label, value]) => (
        <Card key={label} style={{ flexGrow: 1, flexBasis: '45%', padding: 14 }}>
          <Txt size="title">{format.number(value)}</Txt>
          <Txt size="small" tone="muted">
            {t(label)}
          </Txt>
        </Card>
      ))}
    </View>
  );
}

function Kind({ page, items, show }: { page: RolesPage; items: RoleAdvice[]; show: Show }) {
  const t = useText();
  const [first] = items;
  if (!first) return null;
  const { kind, level } = first;
  const unused = kind === 'unused' ? items.flatMap((item) => rolesOf(page, item)).filter((role) => !role.block) : [];
  return (
    <Section title={t(`Advice_${kind}`)} aside={<Badge tone={tones[level]}>{t(`Advice_Level_${level}`)}</Badge>}>
      <Txt tone="muted">{t(`Advice_${kind}Body`)}</Txt>
      {unused.length > 1 && (
        <Button kind="danger" icon="bin" onPress={() => show({ kind: 'delete', roles: unused })}>
          {t('Role_DeleteAll', unused.length)}
        </Button>
      )}
      {items.map((item) => (
        <Item key={item.key} page={page} item={item} show={show} />
      ))}
    </Section>
  );
}

const rolesOf = (page: RolesPage, item: RoleAdvice) =>
  item.roles.flatMap((id) => page.roles.find((role) => role.id === id) ?? []);

function Item({ page, item, show }: { page: RolesPage; item: RoleAdvice; show: Show }) {
  const t = useText();
  const colors = useColors();
  const names = useRightNames();
  const roles = rolesOf(page, item);
  const { kind, reason, rights, people } = item;
  const facts = [
    reason && t(`Advice_By_${reason}`),
    rights.length > 0 && names(rights),
    people > 0 && kind !== 'outOfReach' && t.count('Role_PeopleCount', people),
  ].filter(Boolean);
  return (
    <View
      style={{
        gap: 10,
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.bg,
      }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {roles.map((role) => (
          <RoleButton key={role.id} role={role} onPress={() => edit(role)} />
        ))}
      </View>
      {facts.length > 0 && (
        <Txt size="small" tone="muted">
          {facts.join(' · ')}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!item.dismissed && <Fix kind={kind} roles={roles} show={show} />}
        <Keep item={item} />
      </View>
    </View>
  );
}

function Fix({ kind, roles, show }: { kind: RoleAdvice['kind']; roles: RoleRow[]; show: Show }) {
  const t = useText();
  const [first] = roles;
  if (!first) return null;
  if (kind === 'repeats') {
    const into = roles.filter((role) => role.canGive);
    return into.some((target) => roles.some((role) => role !== target && canFold(role))) ? (
      <Button icon="links" onPress={() => show({ kind: 'merge', from: roles, into })}>
        {t('Role_MergeThese')}
      </Button>
    ) : null;
  }
  if (first.block) return null;
  if (kind === 'strays' || kind === 'labelRights') return <Reset role={first} label={kind === 'labelRights'} />;
  if (kind === 'unused' || kind === 'empty')
    return first.uses.length === 0 ? (
      <Button icon="bin" onPress={() => show({ kind: 'delete', roles })}>
        {t('Role_Delete')}
      </Button>
    ) : null;
  return kind === 'riskyEveryone' || kind === 'riskyRole' ? (
    <Button icon="pencil" onPress={() => edit(first)}>
      {t('Role_EditRights')}
    </Button>
  ) : null;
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
    done: () => t(label ? 'Role_RightsTaken' : 'Role_ResetDone'),
    parts: touched,
  });
  return (
    <Button icon="refresh" busy={change.isPending} onPress={() => change.mutate()}>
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
    done: () => t(item.dismissed ? 'Role_BackAgain' : 'Role_WillKeep'),
    parts: [['roles']],
    show: (_, change) =>
      change(queries.roles, (page) => ({
        ...page,
        advice: page.advice.map((other) => (other.key === item.key ? { ...other, dismissed: !item.dismissed } : other)),
      })),
  });
  return (
    <Button kind="quiet" onPress={() => change.mutate()}>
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
    <Section title={t('Role_WhoCan')}>
      <Txt tone="muted">{t('Role_WhoCanBody')}</Txt>
      {rows.map(({ key, people }) => (
        <View key={key} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30 }}>
            <Txt size="small" bold style={{ flex: 1 }}>
              {t(`Right_${key}` as TextKey)}
            </Txt>
            <Avatars ids={people} />
            <Txt size="small" tone="muted">
              {format.number(people.length)}
            </Txt>
          </View>
          <Bar value={people.length / page.people.length} />
        </View>
      ))}
    </Section>
  );
}
