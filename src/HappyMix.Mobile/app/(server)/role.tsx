import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { astray, canFold, changes, follows, sameSet } from '@/admin/roles/model';
import {
  createRole,
  type RolePreset,
  type RoleRow,
  type RoleShown,
  type RolesPage,
  saveRole,
  saveRolePreset,
  setRolePeople,
} from '@/api/generated';
import type { TextKey } from '@/lib/textKey';
import { useChange } from '../../src/changes';
import { Select } from '../../src/pickers';
import { type Dialog, RoleDialog } from '../../src/roles/Dialogs';
import {
  Fold,
  Note,
  Presets,
  RightsPicker,
  RoleChip,
  RolePeople,
  setId,
  touched,
  useRightNames,
  useRoleName,
  useSetName,
} from '../../src/roles/parts';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  type Action,
  BackButton,
  Button,
  Empty,
  Icon,
  Input,
  Loaded,
  Menu,
  Screen,
  Section,
  Segments,
  Toggle,
  Txt,
} from '../../src/ui';

// Discord's own choice of colors.
const ready = ['#1abc9c', '#2ecc71', '#3498db', '#9b59b6', '#e91e63', '#f1c40f', '#e67e22', '#e74c3c'];

const start = (role: RoleRow | undefined) => ({
  name: role?.name ?? '',
  color: role?.color ?? null,
  hoisted: role?.hoisted ?? false,
  mentionable: role?.mentionable ?? false,
  shown: role?.choice ?? ('auto' as RoleShown),
  set: role?.set ?? null,
  look: role?.lookChoice ?? null,
});

const leave = () => (router.canGoBack() ? router.back() : router.replace('/roles'));

/** One role: its look, its rights and its people. Without an id it makes a new one, maybe like another. */
export default function Role() {
  const t = useText();
  const { queries } = useServer();
  const { id, like } = useLocalSearchParams<{ id?: string; like?: string }>();
  const query = useQuery(queries.roles);
  const page = query.data;
  const role = page?.roles.find((item) => item.id === id);
  if (!page || (id && !role))
    return (
      <Screen onRefresh={query.refetch}>
        <BackButton to="/roles" />
        <Loaded query={query}>{() => <Empty title={t('Role_NoneFound')} />}</Loaded>
      </Screen>
    );
  return (
    <Editor key={id ?? `like-${like}`} page={page} role={role} like={page.roles.find((item) => item.id === like)} />
  );
}

function Editor({ page, role, like }: { page: RolesPage; role?: RoleRow; like?: RoleRow }) {
  const t = useText();
  const { server, person } = useServer();
  const roleName = useRoleName();
  const names = useRightNames();
  const [dialog, setDialog] = useState<Dialog>();
  const from = role ?? like;
  const [look, setLook] = useState(() => start(from));
  const [rights, setRights] = useState(from?.rights ?? []);
  const [people, setPeople] = useState(role?.people ?? []);
  // A new role that was made while its people were refused isn't made twice.
  const made = useRef(role?.id);
  const everyone = role?.id === page.everyoneId;
  const everyones = page.roles.find(({ id }) => id === page.everyoneId)?.rights ?? [];
  // Labels and paid roles only decorate.
  const paid = role?.kind === 'shop';
  const plain = rights.every((right) => everyones.includes(right));
  const label = role ? role.label || (role.kind === 'staff' && plain) : plain;
  const above = page.roles.find(({ id }) => id === role?.above);
  const original = page.roles.find(({ id }) => id === role?.original);
  const change = (next: string[], set = look.set) => {
    setRights(next);
    const gives = next.some((right) => !everyones.includes(right));
    // A role with rights is no longer only for show.
    setLook({ ...look, set: set === 'display' && gives ? null : set });
  };
  const block = role?.block ?? null;
  const blocked = block !== null;
  const giving = role ? role.canGive : page.canManage;
  const moved = changes(role?.people ?? [], people);
  const lookChanged = JSON.stringify(look) !== JSON.stringify(start(role)) || !sameSet(rights, role?.rights ?? []);
  const peopleChanged = moved.add.length + moved.remove.length > 0;
  const save = useChange({
    send: async () => {
      const path = { guildId: server.id };
      const body = { ...look, name: look.name.trim(), rights };
      if (!made.current) made.current = (await createRole({ path, body, throwOnError: true })).data.id;
      else if (lookChanged) await saveRole({ path: { ...path, roleId: made.current }, body, throwOnError: true });
      if (peopleChanged)
        await setRolePeople({ path: { ...path, roleId: made.current }, body: moved, throwOnError: true });
    },
    done: () => t(role ? 'Role_Saved' : 'Role_Made'),
    parts: touched,
    after: leave,
  });
  const targets = page.roles.filter(
    (other) => other.id !== role?.id && other.canGive && !follows(other) && other.kind !== 'personal',
  );
  const used = role?.uses
    .map((use) => (use.name ? `${t(`Role_Use_${use.kind}`)} (${use.name})` : t(`Role_Use_${use.kind}`)))
    .join(', ');
  const actions: Action[] = [];
  if (role && page.canManage && !everyone)
    actions.push({
      label: t('Role_Copy'),
      icon: 'copy',
      onPress: () => router.push({ pathname: '/role', params: { like: role.id } }),
    });
  if (role && canFold(role) && targets.length > 0)
    actions.push({
      label: t('Role_Merge'),
      icon: 'links',
      onPress: () => setDialog({ kind: 'merge', from: [role], into: targets }),
    });
  if (role && above)
    actions.push({ label: t('Role_Raise'), icon: 'up', onPress: () => setDialog({ kind: 'raise', role, above }) });
  if (role && !blocked && !everyone && role.uses.length === 0)
    actions.push({
      label: t('Role_Delete'),
      icon: 'bin',
      danger: true,
      onPress: () => setDialog({ kind: 'delete', roles: [role] }),
    });
  return (
    <Screen
      footer={
        <Button
          kind="primary"
          busy={save.isPending}
          disabled={!look.name.trim() || !(lookChanged || peopleChanged)}
          onPress={() => save.mutate()}
        >
          {t(role ? 'Plan_Save' : 'Role_Create')}
        </Button>
      }
    >
      <BackButton to="/roles" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt size="title" style={{ flex: 1 }}>
          {role ? roleName(role) : t('Role_New')}
        </Txt>
        {actions.length > 0 && <Menu label={t('Role_Actions')} actions={actions} />}
      </View>
      <Txt tone="muted">{role ? t(`Role_Kind_${role.kind}Hint`) : t('Role_NewHint')}</Txt>
      {block && <Note tone="warn" text={t(`Role_Block_${block}`)} />}
      {used && <Note text={`${t('Role_UsedBy')} ${used}`} />}
      {!everyone && (
        <Section title={t('Role_Name')}>
          <Input
            label={t('Role_Name')}
            value={look.name}
            maxLength={100}
            editable={!blocked}
            onChangeText={(name) => setLook({ ...look, name })}
          />
          <Colors value={look.color} disabled={blocked} onChange={(color) => setLook({ ...look, color })} />
        </Section>
      )}
      {!everyone && (
        <Section title={t('Role_OnProfiles')}>
          <Segments
            value={look.shown}
            options={(['auto', 'always', 'never'] as const).map((value) => ({
              value,
              label: t(`Role_Shown_${value}`),
            }))}
            onChange={(shown) => setLook({ ...look, shown })}
          />
          <Txt size="small" tone="subtle">
            {look.shown === 'auto' && role?.choice === 'auto'
              ? t(role.shown ? 'Role_AutoShown' : 'Role_AutoHidden')
              : t('Role_ShownHint')}
          </Txt>
          {label && (
            <Looks
              page={page}
              name={look.name}
              color={look.color}
              paid={paid || role?.kind === 'booster'}
              value={look.look}
              onChange={(value) => setLook({ ...look, look: value })}
            />
          )}
        </Section>
      )}
      <Section title={t('Role_Rights')}>
        {!everyone && (
          <>
            <Presets
              page={paid ? { ...page, presets: page.presets.filter(({ key }) => key === 'display') } : page}
              value={rights}
              disabled={blocked}
              onChoose={(next, preset) => change(next, setId(preset))}
            />
            <Follow
              page={page}
              rights={rights}
              everyones={everyones}
              value={look.set}
              disabled={blocked}
              onChange={(set) => setLook({ ...look, set })}
              reset={(preset) => change(preset.rights, setId(preset))}
            />
            {paid && <Note text={t('Role_LabelRights')} />}
          </>
        )}
        <RightsPicker
          page={page}
          value={rights}
          disabled={blocked}
          onChange={(next) => change(next)}
          off={(right) =>
            paid && !rights.includes(right)
              ? t('Role_LabelRights')
              : !page.canGrant.includes(right) && !rights.includes(right)
                ? t('Role_BotLacks')
                : undefined
          }
        />
        {rights.length > 0 && !everyone && !blocked && <SavePreset rights={rights} />}
      </Section>
      {!everyone && (
        <Fold title={t('Role_More')}>
          <Toggle
            label={t('Role_Hoisted')}
            hint={t('Role_HoistedHint')}
            value={look.hoisted}
            disabled={blocked}
            onChange={(hoisted) => setLook({ ...look, hoisted })}
          />
          <Toggle
            label={t('Role_Mentionable')}
            hint={t('Role_MentionableHint')}
            value={look.mentionable}
            disabled={blocked}
            onChange={(mentionable) => setLook({ ...look, mentionable })}
          />
        </Fold>
      )}
      {role?.kind === 'personal' ? (
        <>
          <Note
            text={
              original
                ? t(
                    'Role_StandsFor',
                    original.name,
                    names(original.extra.filter((right) => !role.extra.includes(right))),
                  )
                : t('Role_OnlyRights')
            }
          />
          <Txt size="small" tone="muted">
            {role.people.map((userId) => person(userId).name).join(', ')}
          </Txt>
        </>
      ) : (
        !everyone && (
          <Section title={t('Role_People')}>
            <RolePeople
              page={page}
              value={people}
              onChange={setPeople}
              locked={(userId) =>
                !giving
                  ? t(role?.kind === 'group' ? 'Role_ByGroup' : 'Role_NotGiven')
                  : role && page.people.find((member) => member.userId === userId)?.rented.includes(role.id)
                    ? t('Role_Rented')
                    : undefined
              }
            />
          </Section>
        )
      )}
      {dialog && (
        <RoleDialog
          dialog={dialog}
          close={() => setDialog(undefined)}
          done={() => {
            // The role is gone, and so is its page.
            setDialog(undefined);
            leave();
          }}
        />
      )}
    </Screen>
  );
}

/** Which set the role follows, and how far it is from it. */
function Follow({
  page,
  rights,
  everyones,
  value,
  disabled,
  onChange,
  reset,
}: {
  page: RolesPage;
  rights: string[];
  everyones: string[];
  value: string | null;
  disabled: boolean;
  onChange: (set: string | null) => void;
  reset: (preset: RolePreset) => void;
}) {
  const t = useText();
  const names = useRightNames();
  const setName = useSetName();
  const followed = page.presets.find((preset) => setId(preset) === value);
  const { more, less } = astray(rights, followed?.rights ?? [], everyones);
  // A role that only decorates can't follow one with rights, and the other way round.
  const free = page.presets.filter(
    (preset) => preset.key !== 'display' || rights.every((right) => everyones.includes(right)),
  );
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" bold>
        {t('Role_Set')}
      </Txt>
      {disabled ? (
        <Txt tone="muted">{followed ? setName(followed) : t('Role_SetNone')}</Txt>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Role_Set')}
            value={value ?? ''}
            onChange={(set) => onChange(set || null)}
            options={[
              { value: '', label: t('Role_SetNone') },
              ...free.map((preset) => ({ value: setId(preset), label: setName(preset) })),
            ]}
          />
        </View>
      )}
      {!followed || more.length + less.length === 0 ? (
        <Txt size="caption" tone="subtle">
          {t(followed ? 'Role_SetOk' : 'Role_SetHint')}
        </Txt>
      ) : (
        <Note tone="warn">
          {more.length > 0 && (
            <Txt size="small" tone="warn">
              {t('Role_SetMore', names(more))}
            </Txt>
          )}
          {less.length > 0 && (
            <Txt size="small" tone="warn">
              {t('Role_SetLess', names(less))}
            </Txt>
          )}
          <Button disabled={disabled} onPress={() => reset(followed)}>
            {t('Role_Reset')}
          </Button>
        </Note>
      )}
    </View>
  );
}

/** How the dashboard dresses a label or a paid role. */
function Looks({
  page,
  name,
  color,
  paid,
  value,
  onChange,
}: {
  page: RolesPage;
  name: string;
  color: string | null;
  paid: boolean;
  value: string | null;
  onChange: (look: string | null) => void;
}) {
  const t = useText();
  const colors = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" bold>
        {t('Role_Look')}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[null, 'none', ...page.looks].map((look) => {
          const title = t(`RoleLook_${look ?? 'auto'}` as TextKey);
          return (
            <Pressable
              key={look ?? 'auto'}
              accessibilityRole="radio"
              accessibilityLabel={title}
              accessibilityState={{ checked: value === look }}
              onPress={() => onChange(look)}
              style={{
                flexGrow: 1,
                flexBasis: '45%',
                minHeight: 64,
                justifyContent: 'space-between',
                gap: 6,
                padding: 10,
                borderRadius: 8,
                borderWidth: 2,
                borderColor: value === look ? colors.mint : colors.border,
              }}
            >
              <RoleChip
                name={name.trim() || t('Role_Name')}
                color={color}
                look={look === 'none' ? null : (look ?? (paid ? 'orbit' : 'shine'))}
              />
              <Txt size="caption" tone="muted">
                {title}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt size="caption" tone="subtle">
        {t('Role_LookHint')}
      </Txt>
    </View>
  );
}

function SavePreset({ rights }: { rights: string[] }) {
  const t = useText();
  const { server } = useServer();
  const [name, setName] = useState('');
  const save = useChange({
    send: () =>
      saveRolePreset({ path: { guildId: server.id }, body: { name: name.trim(), rights }, throwOnError: true }),
    done: () => t('Role_PresetSaved'),
    parts: [['roles']],
    after: () => setName(''),
  });
  return (
    <Fold title={t('Role_PresetSave')}>
      <Input label={t('Role_PresetName')} value={name} maxLength={40} onChangeText={setName} />
      <Button busy={save.isPending} disabled={!name.trim()} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Fold>
  );
}

const isColor = (text: string) => /^#[0-9a-f]{6}$/i.test(text);

function Colors({
  value,
  disabled,
  onChange,
}: {
  value: string | null;
  disabled: boolean;
  onChange: (color: string | null) => void;
}) {
  const t = useText();
  const colors = useColors();
  const own = value !== null && !ready.includes(value);
  const [text, setText] = useState(own ? value : '');
  return (
    <View style={{ gap: 10 }}>
      <Txt size="small" bold>
        {t('Role_Color')}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[null, ...ready, ...(own ? [value] : [])].map((color) => (
          <Pressable
            key={color ?? 'none'}
            accessibilityRole="radio"
            accessibilityLabel={color ?? t('Role_NoColor')}
            accessibilityState={{ checked: value === color, disabled }}
            disabled={disabled}
            onPress={() => {
              setText('');
              onChange(color);
            }}
            style={{
              width: 46,
              height: 46,
              padding: 3,
              borderRadius: 23,
              borderWidth: 2,
              borderColor: value === color ? colors.text : color ? 'transparent' : colors.border,
              opacity: disabled ? 0.45 : 1,
            }}
          >
            <View
              style={{
                flex: 1,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: color ?? undefined,
              }}
            >
              {!color && <Icon name="close" size={18} color={colors.muted} />}
            </View>
          </Pressable>
        ))}
      </View>
      <Input
        label={t('Card_ColorOwn')}
        value={text}
        placeholder="#7c6cf0"
        autoCapitalize="none"
        maxLength={7}
        editable={!disabled}
        onChangeText={(next) => {
          setText(next);
          if (isColor(next)) onChange(next.toLowerCase());
        }}
      />
    </View>
  );
}
