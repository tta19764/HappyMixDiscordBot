import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { rightGroups, sameSet, toggled } from '@/admin/roles/model';
import { type RolePreset, type RoleRow, type RolesPage, removeRolePreset } from '@/api/generated';
import type { TextKey } from '@/lib/textKey';
import { effects } from '@/looks/effects';
import { useChange } from '../changes';
import { clear } from '../color';
import { lookPictures } from '../lookPictures';
import { Blend } from '../looks';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Icon, Input, Picture, type Tone, Txt } from '../ui';

/** Everything that shows roles. */
export const touched = [['roles'], ['cards'], ['members'], ['settings']];

export const useRightNames = () => {
  const t = useText();
  return (keys: readonly string[]) => keys.map((key) => t(`Right_${key}` as TextKey)).join(', ');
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

/** The role's color in Discord. */
export function RoleDot({ color, size = 10 }: { color: string | null; size?: number }) {
  const colors = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color ?? colors.subtle }} />
  );
}

/** A role as a chip. The looks of labels and paid roles stand still here. */
export function RoleChip({ name, color, look }: { name: string; color: string | null; look: string | null }) {
  const colors = useColors();
  const tone = look === 'gold' ? colors.warn : (color ?? colors.violet);
  const work = look && effects[look]?.ground;
  const { sky, violet, pink, coral, warn, mint } = colors;
  const behind =
    look === 'spectrum'
      ? [sky, violet, pink, coral, warn, mint]
      : look === 'flow' || look === 'gold'
        ? [tone, colors.surface, tone]
        : look === 'shine'
          ? [colors.surface, tone, colors.surface]
          : undefined;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        maxWidth: '100%',
        gap: 6,
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 6,
        borderWidth: look === 'pulse' ? 2 : 1,
        borderColor: look ? tone : colors.border,
        backgroundColor: look ? clear(tone, 0.14) : undefined,
        overflow: 'hidden',
      }}
    >
      {work && (
        // What someone with this job sees at work, under the dot.
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 20 }}>
          <Image
            source={lookPictures[work.picture]}
            contentFit="cover"
            contentPosition={{ left: `${work.left}%`, top: `${work.top}%` }}
            accessible={false}
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      )}
      {behind && (
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0.28 }}>
          <Blend colors={behind} />
        </View>
      )}
      <RoleDot color={color} size={8} />
      <Txt size="caption" lines={1} style={{ flexShrink: 1 }}>
        {look === 'stars' ? `✦ ${name}` : name}
      </Txt>
    </View>
  );
}

/** A role that opens when it is pressed. */
export function RoleButton({ role, onPress }: { role: RoleRow; onPress: () => void }) {
  const colors = useColors();
  const name = useRoleName();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        maxWidth: '100%',
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface2,
      }}
    >
      <RoleDot color={role.color} />
      <Txt size="small" bold lines={1} style={{ flexShrink: 1 }}>
        {name(role)}
      </Txt>
    </Pressable>
  );
}

export function Note({
  tone = 'plain',
  text,
  children,
}: {
  tone?: 'plain' | 'warn';
  text?: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View
      style={{
        padding: 12,
        gap: 8,
        borderRadius: 10,
        backgroundColor: tone === 'warn' ? colors.warnTint : colors.surface2,
      }}
    >
      {text && (
        <Txt size="small" tone={tone === 'warn' ? 'warn' : 'muted'}>
          {text}
        </Txt>
      )}
      {children}
    </View>
  );
}

/** A line to tick, with the reason when it can't be. */
export function Tick({
  label,
  hint,
  checked,
  disabled,
  before,
  after,
  onPress,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  before?: ReactNode;
  after?: ReactNode;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 6 }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 5,
          borderWidth: 1.5,
          alignItems: 'center',
          justifyContent: 'center',
          borderColor: checked ? colors.mint : colors.borderStrong,
          backgroundColor: checked ? colors.mintTint : undefined,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        {checked && <Icon name="check" size={16} color={colors.mint} />}
      </View>
      {before}
      <View style={{ flex: 1 }}>
        <Txt tone={disabled ? 'muted' : 'text'}>{label}</Txt>
        {hint && (
          <Txt size="caption" tone="subtle">
            {hint}
          </Txt>
        )}
      </View>
      {after}
    </Pressable>
  );
}

/** A part that opens when its title is pressed. */
export function Fold({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderWidth: 1, borderRadius: 10, borderColor: colors.border, backgroundColor: colors.bg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 12 }}
      >
        <Txt bold style={{ flex: 1 }}>
          {title}
        </Txt>
        {aside && (
          <Txt size="small" tone="subtle">
            {aside}
          </Txt>
        )}
        <Icon name={open ? 'up' : 'chevron'} size={18} color={colors.subtle} />
      </Pressable>
      {open && (
        <View
          style={{ gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}
        >
          {children}
        </View>
      )}
    </View>
  );
}

/** The rights in their groups. `aside` may say where a right comes from, `off` why it can't be changed. */
export function RightsPicker({
  page,
  value,
  onChange,
  disabled,
  aside,
  off,
}: {
  page: RolesPage;
  value: string[];
  onChange: (rights: string[]) => void;
  disabled?: boolean;
  aside?: (right: string) => string | undefined;
  off?: (right: string) => string | undefined;
}) {
  const t = useText();
  const all = value.includes('administrator');
  return (
    <View style={{ gap: 8 }}>
      {rightGroups.map((group) => {
        const rights = page.catalog.filter((right) => right.group === group);
        const ticked = rights.filter(({ key }) => value.includes(key)).length;
        return (
          <Fold
            key={group}
            title={t(`RightGroup_${group}`)}
            aside={all ? t('Role_AllOf') : t('Role_Of', ticked, rights.length)}
          >
            {rights.map(({ key, strong }) => {
              const implied = all && key !== 'administrator';
              const reason = implied ? t('Role_Implied') : off?.(key);
              return (
                <Tick
                  key={key}
                  label={t(`Right_${key}` as TextKey)}
                  hint={reason ?? aside?.(key)}
                  checked={implied || value.includes(key)}
                  disabled={disabled || !!reason}
                  after={strong && <Badge tone="warn">{t('Role_Strong')}</Badge>}
                  onPress={() => onChange(toggled(value, key))}
                />
              );
            })}
          </Fold>
        );
      })}
    </View>
  );
}

/** Ready sets of rights. `base` is what everybody has anyway. */
export function Presets({
  page,
  value,
  base = [],
  disabled,
  onChoose,
}: {
  page: RolesPage;
  value: string[];
  base?: string[];
  disabled?: boolean;
  onChoose: (rights: string[], preset: RolePreset) => void;
}) {
  const t = useText();
  const setName = useSetName();
  const { server } = useServer();
  const remove = useChange<string>({
    send: (presetId) => removeRolePreset({ path: { guildId: server.id, presetId }, throwOnError: true }),
    done: () => t('Role_PresetRemoved'),
    parts: [['roles']],
  });
  const whole = (preset: RolePreset) => [...new Set([...base, ...preset.rights])];
  const chosen = page.presets.find((preset) => sameSet(whole(preset), value));
  return (
    <View style={{ gap: 8 }}>
      <Txt size="small" bold>
        {t('Role_Presets')}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {page.presets.map((preset) => (
          <Button
            key={setId(preset)}
            selected={preset === chosen}
            disabled={disabled}
            onPress={() => onChoose(whole(preset), preset)}
          >
            {setName(preset)}
          </Button>
        ))}
      </View>
      {chosen?.key && (
        <Txt size="caption" tone="subtle">
          {t(`Preset_${chosen.key}Hint` as TextKey)}
        </Txt>
      )}
      {chosen?.id && (
        <Button
          kind="quiet"
          icon="bin"
          disabled={disabled}
          busy={remove.isPending}
          onPress={() => remove.mutate(chosen.id as string)}
        >
          {t('Role_PresetRemove')}
        </Button>
      )}
    </View>
  );
}

const atOnce = 25;

/** People to tick, those already ticked first. */
export function RolePeople({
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
  const [shown, setShown] = useState(atOnce);
  // The order stays while ticking, or names would jump away from under the finger.
  const [first] = useState(value);
  const search = text.trim().toLocaleLowerCase();
  const people = page.people
    .filter(({ userId }) => person(userId).name.toLocaleLowerCase().includes(search))
    .sort((one, other) => Number(first.includes(other.userId)) - Number(first.includes(one.userId)));
  return (
    <View style={{ gap: 4 }}>
      <Input label={t('Role_People')} value={text} onChangeText={setText} placeholder={t('Ppl_Find')} />
      {people.length === 0 && <Txt tone="subtle">{t('Ppl_NobodyFound')}</Txt>}
      {people.slice(0, shown).map(({ userId }) => {
        const { name, avatarUrl } = person(userId);
        const reason = locked?.(userId);
        return (
          <Tick
            key={userId}
            label={name}
            hint={reason}
            checked={value.includes(userId)}
            disabled={!!reason}
            before={<Picture id={userId} name={name} url={avatarUrl} size={28} />}
            onPress={() => onChange(toggled(value, userId))}
          />
        );
      })}
      {people.length > shown && (
        <Button kind="quiet" onPress={() => setShown(shown + 50)}>
          {`+${people.length - shown}`}
        </Button>
      )}
    </View>
  );
}

/** Label and text in one line of a list of consequences. */
export const Effect = ({ tone, label, children }: { tone: Tone; label: string; children: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
    <Badge tone={tone}>{label}</Badge>
    <Txt size="small" style={{ flex: 1 }}>
      {children}
    </Txt>
  </View>
);
