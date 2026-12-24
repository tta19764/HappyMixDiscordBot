import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { ServerSetting } from '@/api/generated';
import { example, isValid, releaseChannel, releaseServer, type Values } from '@/settings/values';
import { choiceText, noChannel, type Page, textKey, valueText, wrongText } from '@/settings/words';
import { Select } from '../pickers';
import { useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Icon, Input, Toggle, Txt } from '../ui';
import { OrderList, TeamList, TwitchList } from './Lists';

/** One setting: its name, what it does, its control and the way back to the usual value. */
export function Row({
  page,
  setting,
  values,
  onChange,
  extra,
}: {
  page: Page;
  setting: ServerSetting;
  values: Values;
  onChange: (value: string) => void;
  extra?: ReactNode;
}) {
  const t = useText();
  const value = values[setting.key] ?? setting.value;
  const label = t(textKey(setting.key));
  // The channels are those of the saved server.
  const otherServer =
    setting.key === releaseChannel &&
    values[releaseServer] !== page.settings.find(({ key }) => key === releaseServer)?.value;
  const blocked = otherServer
    ? releaseServer
    : setting.parent && values[setting.parent] !== 'true'
      ? setting.parent
      : undefined;
  const wrong = !blocked && !isValid(setting, value);
  const hint = otherServer
    ? t('Cfg_SaveServerFirst')
    : blocked
      ? t('Cfg_NeedsParent', t(textKey(blocked)))
      : t(textKey(setting.key, '_Hint'), example(setting.key, values) ?? '');
  const reset = value !== setting.default && !['teams', 'twitchChannels', 'teamNames'].includes(setting.kind) && (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
      <Badge>{t('Cfg_Changed')}</Badge>
      <Pressable
        accessibilityRole="button"
        onPress={() => onChange(setting.default)}
        style={{ minHeight: 40, justifyContent: 'center', flexShrink: 1 }}
      >
        <Txt size="small" tone="muted" style={{ textDecorationLine: 'underline' }}>
          {t('Cfg_Reset', valueText(t, page, setting))}
        </Txt>
      </Pressable>
    </View>
  );
  if (setting.kind === 'toggle')
    return (
      <View>
        <Toggle
          label={label}
          hint={hint}
          value={value === 'true'}
          disabled={!!blocked}
          onChange={(on) => onChange(String(on))}
        />
        {reset}
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      <View style={{ opacity: blocked ? 0.45 : 1 }}>
        <Txt bold>{label}</Txt>
        <Txt size="small" tone="subtle">
          {hint}
        </Txt>
      </View>
      {!blocked && <Control page={page} setting={setting} label={label} value={value} onChange={onChange} />}
      {wrong && (
        <Txt size="small" tone="danger">
          {wrongText(t, setting)}
        </Txt>
      )}
      {!blocked && extra}
      {reset}
    </View>
  );
}

function Control({
  page,
  setting,
  label,
  value,
  onChange,
}: {
  page: Page;
  setting: ServerSetting;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useText();
  const select = (options: { value: string; label: string }[]) => (
    <View style={{ flexDirection: 'row' }}>
      <Select label={label} value={value} onChange={onChange} options={options} />
    </View>
  );
  switch (setting.kind) {
    case 'number':
      return (
        <Input
          label={[
            setting.unit && t(textKey(`Unit.${setting.unit}`)),
            t('Cfg_Range', setting.min ?? 0, setting.max ?? 0),
          ]
            .filter(Boolean)
            .join(' · ')}
          accessibilityLabel={label}
          value={value}
          inputMode="numeric"
          onChangeText={(text) => onChange(text.trim())}
        />
      );
    case 'choice':
      return select(
        setting.choices?.map((choice) => ({ value: choice, label: choiceText(t, page, setting, choice) })) ?? [],
      );
    case 'channel':
      return select([
        { value: '', label: noChannel(t, page, setting) },
        ...(value && !page.channels.some((channel) => channel.id === value)
          ? [{ value, label: t('Cfg_ChannelGone') }]
          : []),
        ...page.channels.map((channel) => ({ value: channel.id, label: `#${channel.name}` })),
      ]);
    case 'timeZone':
      return <Zone value={value} label={label} onChange={onChange} />;
    case 'role':
      return select([
        { value: '', label: t('Cfg_NoPing') },
        ...(value && !page.roles.some((role) => role.id === value) ? [{ value, label: t('Cfg_RoleGone') }] : []),
        ...page.roles.map((role) => ({ value: role.id, label: role.name })),
      ]);
    case 'teams':
      return <TeamList setting={setting} value={value} onChange={onChange} known={page.teams} />;
    case 'twitchChannels':
      return <TwitchList setting={setting} value={value} onChange={onChange} />;
    case 'order':
      return <OrderList setting={setting} value={value} onChange={onChange} />;
    case 'words':
      return <Input label={label} value={value} autoCapitalize="none" autoCorrect={false} onChangeText={onChange} />;
    case 'teamNames':
      return value === 'default' ? (
        <>
          <Txt size="small" tone="muted">
            {t('Cfg_NamesUsual')}
          </Txt>
          <Button onPress={() => onChange(setting.inherited ?? '')}>{t('Cfg_NamesOwn')}</Button>
        </>
      ) : (
        <>
          <Input
            label={label}
            value={value}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="NAVI=3216"
            onChangeText={onChange}
          />
          <Button onPress={() => onChange('default')}>{t('Cfg_NamesReset')}</Button>
        </>
      );
    default:
      return <Roles page={page} label={label} value={value} onChange={onChange} />;
  }
}

function Roles({
  page,
  label,
  value,
  onChange,
}: {
  page: Page;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useText();
  const colors = useColors();
  const chosen = value.split(',').filter(Boolean);
  return (
    <>
      {chosen.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {chosen.map((id) => {
            const role = page.roles.find((item) => item.id === id);
            const name = role?.name ?? `@${id}`;
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={t('Cfg_RemoveRole', name)}
                onPress={() => onChange(chosen.filter((item) => item !== id).join(','))}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  minHeight: 44,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: colors.borderStrong,
                }}
              >
                <View
                  style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: role?.color ?? colors.subtle }}
                />
                <Txt size="small">{name}</Txt>
                <Icon name="close" size={14} />
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={`${label}: ${t('Cfg_AddRole')}`}
          value=""
          onChange={(id) => id && onChange([...chosen, id].join(','))}
          options={[
            { value: '', label: t('Cfg_AddRole') },
            ...page.roles
              .filter((role) => !chosen.includes(role.id))
              .map((role) => ({ value: role.id, label: role.name })),
          ]}
        />
      </View>
    </>
  );
}

const usual = ['UTC', 'Europe/Kyiv', 'Europe/Warsaw', 'Europe/Berlin', 'Europe/London', 'America/New_York'];
const known = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/** The phone's engine may not list the time zones, so one can also be typed in full. */
function Zone({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  const [text, setText] = useState('');
  const typed = text.trim();
  const listed = 'supportedValuesOf' in Intl ? Intl.supportedValuesOf('timeZone') : usual;
  const found = [...new Set(['UTC', ...listed])].filter((zone) =>
    zone.toLowerCase().includes(typed.toLowerCase().replaceAll(' ', '_')),
  );
  if (typed.includes('/') && found.length === 0 && known(typed)) found.push(typed);
  return (
    <>
      <Txt>{value}</Txt>
      <Input
        label={label}
        value={text}
        placeholder="Europe/Kyiv"
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setText}
      />
      {typed.length > 1 &&
        found.slice(0, 6).map((zone) => (
          <Button
            key={zone}
            selected={zone === value}
            onPress={() => {
              onChange(zone);
              setText('');
            }}
          >
            {zone}
          </Button>
        ))}
    </>
  );
}
