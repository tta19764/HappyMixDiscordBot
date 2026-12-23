import { useRef, useState } from 'react';
import {
  createRole,
  type RoleRow,
  type RoleShown,
  type RolesPage,
  saveRole,
  saveRolePreset,
  setRolePeople,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { type Action, ActionMenu, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Field, inputClass, More, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note } from '../parts';
import { canFold, changes, sameSet } from './model';
import { type Dialog, PeoplePicker, Presets, RightsPicker, touched, useRoleName } from './parts';

// Discord's own choice of colors.
const colors = ['#1abc9c', '#2ecc71', '#3498db', '#9b59b6', '#e91e63', '#f1c40f', '#e67e22', '#e74c3c'];

const start = (role: RoleRow | undefined) => ({
  name: role?.name ?? '',
  color: role?.color ?? null,
  hoisted: role?.hoisted ?? false,
  mentionable: role?.mentionable ?? false,
  shown: role?.choice ?? ('auto' as RoleShown),
});

/** One role: its look, its rights and its people. Without a role it makes a new one, maybe like another. */
export function RoleSheet({
  page,
  role,
  like,
  open,
  close,
  show,
}: {
  page: RolesPage;
  role?: RoleRow;
  like?: RoleRow;
  open: boolean;
  close: () => void;
  show: (dialog: Dialog) => void;
}) {
  const t = useText();
  const { server, person } = useServer();
  const roleName = useRoleName();
  const from = role ?? like;
  const [look, setLook] = useState(() => start(from));
  const [rights, setRights] = useState(from?.rights ?? []);
  const [people, setPeople] = useState(role?.people ?? []);
  // A new role that was made while its people were refused isn't made twice.
  const made = useRef(role?.id);
  const everyone = role?.id === page.everyoneId;
  const blocked = role?.block ?? null;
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
    done: role ? 'Role_Saved' : 'Role_Made',
    refresh: touched,
    after: close,
  });
  const targets = page.roles.filter((other) => other.id !== role?.id && other.canGive && other.kind !== 'personal');
  const actions: Action[] = role
    ? [
        ...(page.canManage && !everyone
          ? [{ label: t('Role_Copy'), icon: 'copy', onSelect: () => show({ kind: 'edit', like: role }) } as const]
          : []),
        ...(canFold(role) && targets.length > 0
          ? [
              {
                label: t('Role_Merge'),
                icon: 'links',
                onSelect: () => show({ kind: 'merge', from: [role], into: targets }),
              } as const,
            ]
          : []),
        ...(!blocked && !everyone && role.uses.length === 0
          ? [
              {
                label: t('Role_Delete'),
                icon: 'bin',
                danger: true,
                onSelect: () => show({ kind: 'delete', roles: [role] }),
              } as const,
            ]
          : []),
      ]
    : [];
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={role ? roleName(role) : t('Role_New')}
      description={role ? t(`Role_Kind_${role.kind}Hint`) : t('Role_NewHint')}
      footer={
        <div className="flex gap-2">
          <Button
            variant="primary"
            busy={save.isPending}
            disabled={!look.name.trim() || !(lookChanged || peopleChanged)}
            onClick={() => save.mutate()}
            className="flex-1"
          >
            {t(role ? 'Plan_Save' : 'Role_Create')}
          </Button>
          {actions.length > 0 && (
            <ActionMenu
              trigger={
                <IconButton label={t('Role_Actions')}>
                  <Icon name="more" />
                </IconButton>
              }
              actions={actions}
            />
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {blocked && <Note tone="warn">{t(`Role_Block_${blocked}`)}</Note>}
        {role && role.uses.length > 0 && (
          <Note>
            {t('Role_UsedBy')}{' '}
            {role.uses
              .map((use) => (use.name ? `${t(`Role_Use_${use.kind}`)} (${use.name})` : t(`Role_Use_${use.kind}`)))
              .join(', ')}
          </Note>
        )}
        {!everyone && (
          <fieldset disabled={!!blocked} className={cn('space-y-6', blocked && 'opacity-60')}>
            <Field label={t('Role_Name')}>
              <input
                value={look.name}
                maxLength={100}
                onChange={(event) => setLook({ ...look, name: event.target.value })}
                className={inputClass}
              />
            </Field>
            <Colors value={look.color} onChange={(color) => setLook({ ...look, color })} />
          </fieldset>
        )}
        {!everyone && (
          <div>
            <p aria-hidden="true" className="mb-1.5 text-small font-medium">
              {t('Role_OnProfiles')}
            </p>
            <Segments
              label={t('Role_OnProfiles')}
              value={look.shown}
              options={(['auto', 'always', 'never'] as const).map((value) => ({
                value,
                label: t(`Role_Shown_${value}`),
              }))}
              onChange={(shown) => setLook({ ...look, shown })}
              fill
            />
            <p className="mt-1.5 text-caption text-text-subtle">
              {look.shown === 'auto' && role
                ? t(role.choice === 'auto' ? (role.shown ? 'Role_AutoShown' : 'Role_AutoHidden') : 'Role_ShownHint')
                : t('Role_ShownHint')}
            </p>
          </div>
        )}
        <fieldset disabled={!!blocked} className={cn('min-w-0 space-y-3', blocked && 'opacity-60')}>
          {!everyone && <Presets page={page} value={rights} onChoose={setRights} />}
          <RightsPicker
            page={page}
            value={rights}
            onChange={setRights}
            off={(right) =>
              !page.canGrant.includes(right) && !rights.includes(right) ? t('Role_BotLacks') : undefined
            }
          />
          {rights.length > 0 && !everyone && <SavePreset rights={rights} />}
        </fieldset>
        {!everyone && (
          <fieldset disabled={!!blocked}>
            <More label={t('Role_More')}>
              <Toggle
                label={t('Role_Hoisted')}
                hint={t('Role_HoistedHint')}
                checked={look.hoisted}
                onChange={(hoisted) => setLook({ ...look, hoisted })}
              />
              <Toggle
                label={t('Role_Mentionable')}
                hint={t('Role_MentionableHint')}
                checked={look.mentionable}
                onChange={(mentionable) => setLook({ ...look, mentionable })}
              />
            </More>
          </fieldset>
        )}
        {!everyone &&
          (role?.kind === 'personal' ? (
            role.ownerOf && <Note>{t('Role_PersonalOf', person(role.ownerOf).name)}</Note>
          ) : (
            <div>
              <PeoplePicker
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
            </div>
          ))}
      </div>
    </Sheet>
  );
}

function SavePreset({ rights }: { rights: string[] }) {
  const t = useText();
  const { server } = useServer();
  const [name, setName] = useState('');
  const save = useChange({
    send: () =>
      saveRolePreset({ path: { guildId: server.id }, body: { name: name.trim(), rights }, throwOnError: true }),
    done: 'Role_PresetSaved',
    refresh: [['roles']],
    after: () => setName(''),
  });
  return (
    <More label={t('Role_PresetSave')}>
      <div className="flex gap-2">
        <input
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          aria-label={t('Role_PresetName')}
          placeholder={t('Role_PresetName')}
          className={inputClass}
        />
        <Button busy={save.isPending} disabled={!name.trim()} onClick={() => save.mutate()}>
          {t('Plan_Save')}
        </Button>
      </div>
    </More>
  );
}

const swatch =
  'relative grid size-9 cursor-pointer place-items-center rounded-full has-checked:ring-2 has-checked:ring-text has-checked:ring-offset-2 has-checked:ring-offset-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-brand max-md:size-11';

function Colors({ value, onChange }: { value: string | null; onChange: (color: string | null) => void }) {
  const t = useText();
  const own = value !== null && !colors.includes(value);
  return (
    <fieldset>
      <legend className="mb-2 text-small font-medium">{t('Role_Color')}</legend>
      <div className="flex flex-wrap gap-2.5">
        {[null, ...colors].map((color) => (
          <label
            key={color ?? 'none'}
            title={color ?? t('Role_NoColor')}
            className={cn(swatch, !color && 'border border-border-strong text-text-muted')}
            style={color ? { background: color } : undefined}
          >
            <input
              type="radio"
              name="role-color"
              checked={value === color}
              onChange={() => onChange(color)}
              aria-label={color ?? t('Role_NoColor')}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {!color && <Icon name="close" />}
          </label>
        ))}
        <label
          title={t('Card_ColorOwn' as TextKey)}
          className={cn(swatch, own ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : 'text-white')}
          style={{
            background:
              own && value
                ? value
                : 'conic-gradient(var(--hm-c-sky), var(--hm-c-violet), var(--hm-c-pink), var(--hm-c-coral), var(--hm-c-amber), var(--hm-c-mint), var(--hm-c-sky))',
          }}
        >
          <input
            type="color"
            value={value ?? '#7c6cf0'}
            onChange={(event) => onChange(event.target.value)}
            aria-label={t('Card_ColorOwn')}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
          <Icon name="pencil" className="drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]" />
        </label>
      </div>
    </fieldset>
  );
}
