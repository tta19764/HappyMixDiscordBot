import { type ReactNode, useState } from 'react';
import type { RolePreset, RoleRow, RolesPage } from '@/api/generated';
import { removeRolePreset } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Badge, Button, type Tone } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { RoleDot } from '@/people/RoleChips';
import { Check, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { rightGroups, sameSet, toggled } from './model';

/** Everything that shows roles. */
export const touched = [['roles'], ['cards'], ['members'], ['settings']];

/** The windows over the page; one is open at a time. */
export type Dialog =
  | { kind: 'edit'; role?: RoleRow; like?: RoleRow }
  | { kind: 'delete'; roles: RoleRow[] }
  | { kind: 'merge'; from: RoleRow[]; into: RoleRow[] }
  | { kind: 'raise'; role: RoleRow; above: RoleRow }
  | { kind: 'person'; userId: string };

export const useRightNames = () => {
  const t = useText();
  const { format } = useServer();
  return (keys: readonly string[]) => format.list(keys.map((key) => t(`Right_${key}` as TextKey)));
};

const tones: Partial<Record<RoleRow['kind'], Tone>> = { staff: 'warn', display: 'good', booster: 'info', shop: 'info' };

export function KindBadge({ role }: { role: RoleRow }) {
  const t = useText();
  return <Badge tone={tones[role.kind]}>{t(`Role_Kind_${role.kind}`)}</Badge>;
}

/** What names a set: the key of a ready one, the id of a saved one. */
export const setId = (preset: RolePreset) => preset.id ?? preset.key ?? '';

export const useSetName = () => {
  const t = useText();
  return (preset: RolePreset) => preset.name ?? t(`Preset_${preset.key}` as TextKey);
};

export const useRoleName = () => {
  const t = useText();
  return (role: RoleRow) => (role.kind === 'everyone' ? t('Role_Everyone') : role.name);
};

/** A role that opens when it is pressed. */
export function RoleButton({ role, onClick }: { role: RoleRow; onClick: () => void }) {
  const name = useRoleName();
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-8 max-w-full items-center gap-2 rounded-control border border-border bg-surface-2 px-2.5 text-small font-medium transition-colors duration-120 hover:border-border-hover max-md:min-h-11"
    >
      <RoleDot color={role.color} />
      <span className="truncate">{name(role)}</span>
    </button>
  );
}

/** The rights in their groups. `aside` may say where a right comes from, `off` why it can't be changed. */
export function RightsPicker({
  page,
  value,
  onChange,
  aside,
  off,
}: {
  page: RolesPage;
  value: string[];
  onChange: (rights: string[]) => void;
  aside?: (right: string) => string | undefined;
  off?: (right: string) => string | undefined;
}) {
  const t = useText();
  const all = value.includes('administrator');
  return (
    <div className="space-y-2">
      {rightGroups.map((group) => {
        const rights = page.catalog.filter((right) => right.group === group);
        const ticked = rights.filter(({ key }) => value.includes(key)).length;
        return (
          <details key={group} className="group rounded-card border border-border bg-bg">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-card px-3 hover:bg-hover">
              <span className="flex-1 font-medium">{t(`RightGroup_${group}`)}</span>
              <span className="text-small text-text-subtle">
                {all ? t('Role_AllOf') : t('Role_Of', ticked, rights.length)}
              </span>
              <Icon name="chevron" className="text-text-subtle group-open:rotate-180" />
            </summary>
            <div className="border-t border-border px-3 py-1">
              {rights.map(({ key, strong }) => {
                const implied = all && key !== 'administrator';
                const reason = implied ? t('Role_Implied') : off?.(key);
                return (
                  <div key={key} className={cn('flex items-start gap-2', reason && 'text-text-muted')}>
                    <div className="min-w-0 flex-1">
                      <Check
                        label={t(`Right_${key}` as TextKey)}
                        hint={reason ?? aside?.(key)}
                        checked={implied || value.includes(key)}
                        disabled={!!reason}
                        onChange={() => onChange(toggled(value, key))}
                      />
                    </div>
                    {strong && (
                      <span className="mt-2">
                        <Badge tone="warn">{t('Role_Strong')}</Badge>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </div>
  );
}

const chip =
  'inline-flex min-h-9 items-center gap-2 rounded-control border border-border-strong px-3 text-small font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset max-md:min-h-11';

/** Ready sets of rights. `base` is what everybody has anyway. */
export function Presets({
  page,
  value,
  base = [],
  onChoose,
}: {
  page: RolesPage;
  value: string[];
  base?: string[];
  onChoose: (rights: string[], preset: RolePreset) => void;
}) {
  const t = useText();
  const setName = useSetName();
  const { server } = useServer();
  const remove = useChange<string>({
    send: (presetId) => removeRolePreset({ path: { guildId: server.id, presetId }, throwOnError: true }),
    done: 'Role_PresetRemoved',
    refresh: [['roles']],
  });
  const whole = (preset: RolePreset) => [...new Set([...base, ...preset.rights])];
  const chosen = page.presets.find((preset) => sameSet(whole(preset), value));
  return (
    <fieldset>
      <legend className="mb-1.5 text-small font-medium">{t('Role_Presets')}</legend>
      <div className="flex flex-wrap gap-2">
        {page.presets.map((preset) => (
          <button
            key={setId(preset)}
            type="button"
            aria-pressed={preset === chosen}
            onClick={() => onChoose(whole(preset), preset)}
            className={chip}
          >
            {setName(preset)}
          </button>
        ))}
      </div>
      {chosen?.key && (
        <p className="mt-1.5 text-caption text-text-subtle">{t(`Preset_${chosen.key}Hint` as TextKey)}</p>
      )}
      {chosen?.id && (
        <Button variant="quiet" className="mt-1 px-2" onClick={() => remove.mutate(chosen.id as string)}>
          <Icon name="bin" />
          {t('Role_PresetRemove')}
        </Button>
      )}
    </fieldset>
  );
}

/** People to tick, those already ticked first. */
export function PeoplePicker({
  page,
  value,
  locked,
  onChange,
}: {
  page: RolesPage;
  value: string[];
  locked?: (userId: string) => string | undefined;
  onChange: (people: string[]) => void;
}) {
  const t = useText();
  const { person } = useServer();
  const [text, setText] = useState('');
  // The order stays while ticking, or names would jump away from under the finger.
  const [first] = useState(value);
  const search = text.trim().toLocaleLowerCase();
  const people = page.people
    .filter(({ userId }) => person(userId).name.toLocaleLowerCase().includes(search))
    .toSorted((one, other) => Number(first.includes(other.userId)) - Number(first.includes(one.userId)));
  return (
    <>
      <Field label={t('Role_People')}>
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('Ppl_Find')}
          className={inputClass}
        />
      </Field>
      <ul className="mt-2 max-h-72 overflow-y-auto rounded-card border border-border bg-bg px-3 py-1">
        {people.length === 0 && <li className="py-2 text-small text-text-subtle">{t('Ppl_NobodyFound')}</li>}
        {people.map(({ userId }) => {
          const { name, avatarUrl } = person(userId);
          const reason = locked?.(userId);
          return (
            <li key={userId}>
              <label className={cn('flex min-h-11 items-center gap-3', !reason && 'cursor-pointer')}>
                <input
                  type="checkbox"
                  className="size-4.5 shrink-0 accent-brand"
                  checked={value.includes(userId)}
                  disabled={!!reason}
                  onChange={() => onChange(toggled(value, userId))}
                />
                <Avatar id={userId} name={name} url={avatarUrl} className="size-7" />
                <span className="min-w-0 flex-1 truncate">
                  {name}
                  {reason && <span className="block truncate text-caption text-text-subtle">{reason}</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Label and text in one line of a list of consequences. */
export const Effect = ({ tone, label, children }: { tone: Tone; label: string; children: ReactNode }) => (
  <li className="flex items-start gap-2">
    <Badge tone={tone}>{label}</Badge>
    <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
  </li>
);
