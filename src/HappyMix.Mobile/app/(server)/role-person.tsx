import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { changes, follows, sameSet, sources, strongRights, tickedRights, toggled } from '@/admin/roles/model';
import { type RightsPreview, type RolePerson, type RolesPage, setPersonRights, setPersonRoles } from '@/api/generated';
import { useChange } from '../../src/changes';
import {
  Effect,
  Note,
  Presets,
  RightsPicker,
  RoleDot,
  Tick,
  touched,
  useRightNames,
  useRoleName,
} from '../../src/roles/parts';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import { BackButton, Badge, Button, Empty, Loaded, Screen, Section, Segments, Txt } from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

type Mode = 'roles' | 'rights';

/** One member's access: either which roles they have, or exactly what they may do. */
export default function PersonAccess() {
  const t = useText();
  const { queries } = useServer();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery(queries.roles);
  const member = query.data?.people.find(({ userId }) => userId === id);
  if (query.data && member) return <Access key={id} page={query.data} member={member} />;
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/roles" />
      <Loaded query={query}>{() => <Empty title={t('Ppl_NobodyFound')} />}</Loaded>
    </Screen>
  );
}

function Access({ page, member }: { page: RolesPage; member: RolePerson }) {
  const t = useText();
  const colors = useColors();
  const { server, queries, person } = useServer();
  const [mode, setMode] = useState<Mode>('roles');
  const [roles, setRoles] = useState(member.roles);
  const [before] = useState(() => tickedRights(page, member));
  const [rights, setRights] = useState(before);
  const moved = changes(member.roles, roles);
  const path = { guildId: server.id, memberId: member.userId };
  const shownRights = useDebounced(rights);
  const changed = !sameSet(rights, before);
  const preview = useQuery({
    ...queries.rightsPreview(member.userId, shownRights),
    enabled: mode === 'rights' && changed && !member.owner,
  });
  const save = useChange({
    send: async (): Promise<unknown> =>
      mode === 'roles'
        ? setPersonRoles({ path, body: moved, throwOnError: true })
        : setPersonRights({ path, body: { rights }, throwOnError: true }),
    done: () => t('Role_AccessSaved'),
    parts: touched,
    after: () => (router.canGoBack() ? router.back() : router.replace('/roles')),
  });
  const old = preview.isPlaceholderData || shownRights !== rights;
  const ready =
    mode === 'roles'
      ? moved.add.length + moved.remove.length > 0
      : // What is saved is always what the preview says.
        changed && preview.isSuccess && !old && preview.data.lacking.length === 0;
  // The preview stands next to the button, where it is seen before saving.
  const outcome =
    mode === 'rights' &&
    changed &&
    !member.owner &&
    (preview.data ? (
      <Outcome page={page} old={old} {...preview.data} />
    ) : preview.isError ? (
      <Note tone="warn" text={preview.error.message || t('Error_Block')} />
    ) : (
      <ActivityIndicator color={colors.mint} style={{ margin: 16 }} />
    ));
  return (
    <Screen
      footer={
        <Button kind="primary" busy={save.isPending} disabled={!ready} onPress={() => save.mutate()}>
          {t('Plan_Save')}
        </Button>
      }
    >
      <BackButton to="/roles" />
      <Txt size="title">{person(member.userId).name}</Txt>
      <Segments
        value={mode}
        onChange={setMode}
        options={[
          { value: 'roles', label: t('Role_Tab_Roles') },
          { value: 'rights', label: t('Role_Rights') },
        ]}
      />
      <Txt tone="muted">{t(mode === 'roles' ? 'Role_PersonRoles' : 'Role_PersonRights')}</Txt>
      {mode === 'roles' ? (
        <RoleList page={page} member={member} value={roles} onChange={setRoles} />
      ) : member.owner ? (
        <Note text={t('Role_OwnerHas')} />
      ) : (
        <>
          <Rights page={page} member={member} value={rights} onChange={setRights} />
          {outcome}
        </>
      )}
    </Screen>
  );
}

interface Choosing {
  page: RolesPage;
  member: RolePerson;
  value: string[];
  onChange: (value: string[]) => void;
}

function RoleList({ page, member, value, onChange }: Choosing) {
  const t = useText();
  const strong = strongRights(page);
  const listed = page.roles.filter(
    (role) =>
      role.id !== page.everyoneId &&
      !follows(role) &&
      (member.roles.includes(role.id) || (role.canGive && role.kind !== 'separator' && role.kind !== 'personal')),
  );
  return (
    <Section title={t('Role_Tab_Roles')}>
      {listed.map((role) => {
        const reason = member.rented.includes(role.id)
          ? t('Role_Rented')
          : role.canGive
            ? undefined
            : t(role.block ? `Role_Block_${role.block}` : 'Role_NotGiven');
        return (
          <Tick
            key={role.id}
            label={role.name}
            hint={reason}
            checked={value.includes(role.id)}
            disabled={!!reason}
            before={<RoleDot color={role.color} />}
            after={role.extra.some((right) => strong.has(right)) && <Badge tone="warn">{t('Role_Strong')}</Badge>}
            onPress={() => onChange(toggled(value, role.id))}
          />
        );
      })}
    </Section>
  );
}

function Rights({ page, member, value, onChange }: Choosing) {
  const t = useText();
  const roleName = useRoleName();
  const given = sources(page, member);
  const everyone = page.roles.find((role) => role.id === page.everyoneId)?.rights ?? [];
  return (
    <Section title={t('Role_Rights')}>
      <Presets page={page} value={value} base={everyone} onChoose={onChange} />
      <RightsPicker
        page={page}
        value={value}
        onChange={onChange}
        aside={(right) => {
          const roles = given.get(right);
          return roles && t('Role_From', roles.map(roleName).join(', '));
        }}
        off={(right) =>
          everyone.includes(right)
            ? t('Role_EveryoneHas')
            : !page.canGrant.includes(right) && !value.includes(right)
              ? t('Role_BotLacks')
              : undefined
        }
      />
    </Section>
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
  const names = useRightNames();
  const role = (id: string | null) => page.roles.find((item) => item.id === id);
  const roles = (ids: string[]) => ids.map((id) => role(id)?.name ?? id).join(', ');
  const base = role(original);
  const less = base?.extra.filter((right) => !own.includes(right)) ?? [];
  return (
    <View accessibilityLiveRegion="polite" style={{ opacity: old ? 0.5 : 1 }}>
      <Section title={t('Role_Outcome')}>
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
            {[
              base ? t('Role_GetsCopy', base.name, names(less)) : names(own),
              (makes || shares) && t(makes ? 'Role_CopyMade' : 'Role_CopyShared'),
            ]
              .filter(Boolean)
              .join('\n')}
          </Effect>
        )}
        {stuck.length > 0 && (
          <Effect tone="info" label={t('Role_Stays')}>
            {names(stuck)}
          </Effect>
        )}
        {lacking.length > 0 && (
          <Effect tone="bad" label={t('Role_CantGive')}>
            {names(lacking)}
          </Effect>
        )}
        {closed.length > 0 && (
          <Txt size="small" tone="muted">
            {t('Role_Closes', roles(closed))}
          </Txt>
        )}
        {remove.length + add.length + own.length + stuck.length + lacking.length === 0 && !base && (
          <Txt size="small">{t('Role_OwnRoleGoes')}</Txt>
        )}
      </Section>
    </View>
  );
}
