import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Person } from '@/api/generated';
import { Choice } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Card, Icon, Input, Picture, Sheet, Txt } from '../ui';

export function Head({ title, lead }: { title: string; lead?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Txt size="title">{title}</Txt>
      {lead && <Txt tone="muted">{lead}</Txt>}
    </View>
  );
}

export function Note({ tone = 'plain', children }: { tone?: 'plain' | 'warn' | 'good'; children: string }) {
  const colors = useColors();
  return (
    <View
      style={{
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: tone === 'plain' ? colors.border : 'transparent',
        backgroundColor: { plain: colors.surface, warn: colors.warnTint, good: colors.mintTint }[tone],
      }}
    >
      <Txt size="small" tone={{ plain: 'muted', warn: 'warn', good: 'mint' }[tone] as 'muted' | 'warn' | 'mint'}>
        {children}
      </Txt>
    </View>
  );
}

/** A row that opens to say more. */
export function Fold({
  title,
  hint,
  aside,
  lines,
  children,
}: {
  title: string;
  hint?: string;
  aside?: ReactNode;
  /** How much of a long title shows while the row is closed. */
  lines?: number;
  children: ReactNode;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ padding: 0, borderColor: open ? colors.borderStrong : colors.border }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, padding: 14 }}
      >
        <View style={{ flex: 1 }}>
          <Txt bold={!lines} lines={open ? undefined : lines}>
            {title}
          </Txt>
          {hint ? (
            <Txt size="small" tone="subtle">
              {hint}
            </Txt>
          ) : null}
        </View>
        {aside}
        <Icon name={open ? 'up' : 'chevron'} size={16} color={colors.subtle} />
      </Pressable>
      {open && <View style={{ gap: 12, padding: 14, borderTopWidth: 1, borderColor: colors.border }}>{children}</View>}
    </Card>
  );
}

/** One thing of a list, with what is known about it. */
export function Line({
  title,
  hint,
  onPress,
  children,
}: {
  title: string;
  hint?: string;
  onPress?: () => void;
  children?: ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
      <Pressable
        disabled={!onPress}
        accessibilityRole={onPress ? 'link' : undefined}
        onPress={onPress}
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: 170 }}
      >
        <Txt style={onPress && { textDecorationLine: 'underline' }}>{title}</Txt>
        {hint ? (
          <Txt size="small" tone="subtle">
            {hint}
          </Txt>
        ) : null}
      </Pressable>
      {children}
    </View>
  );
}

/** One member out of everyone, oneself too. */
export function PersonSelect({
  label,
  hint,
  value,
  people,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  people: Person[];
  onChange: (id: string) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { person } = useServer();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const search = text.trim().toLocaleLowerCase();
  const found = people
    .filter(({ name }) => name.toLocaleLowerCase().includes(search))
    .sort((one, other) => one.name.localeCompare(other.name));
  return (
    <View style={{ gap: 6 }}>
      <Txt bold>{label}</Txt>
      {hint && (
        <Txt size="small" tone="subtle">
          {hint}
        </Txt>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? person(value).name : t('Lnk_Choose')}`}
        onPress={() => setOpen(true)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 48,
          paddingHorizontal: 12,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.borderStrong,
        }}
      >
        {value !== '' && <Picture id={value} name={person(value).name} url={person(value).avatarUrl} size={28} />}
        <Txt style={{ flex: 1 }} lines={1} tone={value ? 'text' : 'muted'}>
          {value ? person(value).name : t('Lnk_Choose')}
        </Txt>
        <Icon name="chevron" size={16} color={colors.subtle} />
      </Pressable>
      <Sheet open={open} close={() => setOpen(false)} title={label}>
        <Input label={t('Plan_FindPeople')} value={text} onChangeText={setText} />
        {found.slice(0, 30).map((one) => (
          <Choice
            key={one.id}
            label={one.name}
            selected={one.id === value}
            before={<Picture id={one.id} name={one.name} url={one.avatarUrl} />}
            onPress={() => {
              setOpen(false);
              setText('');
              onChange(one.id);
            }}
          />
        ))}
        {found.length === 0 && <Txt tone="muted">{t('Search_None')}</Txt>}
        {found.length > 30 && (
          <Txt size="small" tone="subtle">
            {`+${found.length - 30}`}
          </Txt>
        )}
      </Sheet>
    </View>
  );
}
