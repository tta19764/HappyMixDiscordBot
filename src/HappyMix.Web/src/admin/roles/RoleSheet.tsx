import { useRef, useState } from 'react';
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
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { type Action, ActionMenu, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { RoleChip } from '@/people/RoleChips';
import { Field, inputClass, More, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note } from '../parts';
import { astray, canFold, changes, follows, sameSet } from './model';
import {
  type Dialog,
  PeoplePicker,
  Presets,
  RightsPicker,
  setId,
  touched,
  useRightNames,
  useRoleName,
  useSetName,
} from './parts';

// Discord's own choice of colors.
const colors = ['#1abc9c', '#2ecc71', '#3498db', '#9b59b6', '#e91e63', '#f1c40f', '#e67e22', '#e74c3c'];

const start = (role: RoleRow | undefined) => ({
  name: role?.name ?? '',
  color: role?.color ?? null,
  hoisted: role?.hoisted ?? false,
  mentionable: role?.mentionable ?? false,
  shown: role?.choice ?? ('auto' as RoleShown),
  set: role?.set ?? null,
  look: role?.lookChoice ?? null,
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
  const { server, person, format } = useServer();
  const roleName = useRoleName();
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
  const names = useRightNames();
  const change = (next: string[], set = look.set) => {
    setRights(next);
    const gives = next.some((right) => !everyones.includes(right));
    // A role with rights is no longer only for show.
    setLook({ ...look, set: set === 'display' && gives ? null : set });
  };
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
  const targets = page.roles.filter(
    (other) => other.id !== role?.id && other.canGive && !follows(other) && other.kind !== 'personal',
  );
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
        ...(above
          ? [{ label: t('Role_Raise'), icon: 'up', onSelect: () => show({ kind: 'raise', role, above }) } as const]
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
        {!everyone && label && (
          <Looks
            page={page}
            name={look.name}
            color={look.color}
            paid={paid || role?.kind === 'booster'}
            value={look.look}
            onChange={(value) => setLook({ ...look, look: value })}
          />
        )}
        <fieldset disabled={!!blocked} className={cn('min-w-0 space-y-3', blocked && 'opacity-60')}>
          {!everyone && (
            <>
              <Presets
                page={paid ? { ...page, presets: page.presets.filter(({ key }) => key === 'display') } : page}
                value={rights}
                onChoose={(next, preset) => change(next, setId(preset))}
              />
              <Follow
                page={page}
                rights={rights}
                everyones={everyones}
                value={look.set}
                onChange={(set) => setLook({ ...look, set })}
                reset={(preset) => change(preset.rights, setId(preset))}
              />
              {paid && <Note>{t('Role_LabelRights')}</Note>}
            </>
          )}
          <RightsPicker
            page={page}
            value={rights}
            onChange={(next) => change(next)}
            off={(right) =>
              paid && !rights.includes(right)
                ? t('Role_LabelRights')
                : !page.canGrant.includes(right) && !rights.includes(right)
                  ? t('Role_BotLacks')
                  : undefined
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
            <div className="space-y-3">
              <Note>
                {original
                  ? t(
                      'Role_StandsFor',
                      original.name,
                      names(original.extra.filter((right) => !role.extra.includes(right))),
                    )
                  : t('Role_OnlyRights')}
              </Note>
              <p className="text-small text-text-muted">{format.list(role.people.map((id) => person(id).name))}</p>
            </div>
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

/** Which set the role follows, and how far it is from it. */
function Follow({
  page,
  rights,
  everyones,
  value,
  onChange,
  reset,
}: {
  page: RolesPage;
  rights: string[];
  everyones: string[];
  value: string | null;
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
    <div>
      <Field label={t('Role_Set')}>
        <select value={value ?? ''} onChange={(event) => onChange(event.target.value || null)} className={inputClass}>
          <option value="">{t('Role_SetNone')}</option>
          {free.map((preset) => (
            <option key={setId(preset)} value={setId(preset)}>
              {setName(preset)}
            </option>
          ))}
        </select>
      </Field>
      <div aria-live="polite" className="mt-1.5">
        {!followed ? (
          <p className="text-caption text-text-subtle">{t('Role_SetHint')}</p>
        ) : more.length + less.length === 0 ? (
          <p className="text-caption text-text-subtle">{t('Role_SetOk')}</p>
        ) : (
          <Note tone="warn">
            {more.length > 0 && <span className="block">{t('Role_SetMore', names(more))}</span>}
            {less.length > 0 && <span className="block">{t('Role_SetLess', names(less))}</span>}
            <Button className="mt-2" onClick={() => reset(followed)}>
              {t('Role_Reset')}
            </Button>
          </Note>
        )}
      </div>
    </div>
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
  return (
    <fieldset>
      <legend className="mb-2 text-small font-medium">{t('Role_Look')}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[null, 'none', ...page.looks].map((look) => (
          <label
            key={look ?? 'auto'}
            className="relative flex min-h-16 cursor-pointer flex-col items-start justify-between gap-1.5 rounded-control border border-border bg-surface p-2 hover:border-border-hover has-checked:border-brand has-checked:ring-1 has-checked:ring-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name="role-look"
              checked={value === look}
              onChange={() => onChange(look)}
              aria-label={t(`RoleLook_${look ?? 'auto'}` as TextKey)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <RoleChip
              name={name.trim() || t('Role_Name')}
              color={color}
              look={look === 'none' ? null : (look ?? (paid ? 'orbit' : 'shine'))}
              className="max-w-full"
            />
            <span aria-hidden="true" className="text-caption text-text-muted">
              {t(`RoleLook_${look ?? 'auto'}` as TextKey)}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-caption text-text-subtle">{t('Role_LookHint')}</p>
    </fieldset>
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
