import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import {
  heroes,
  heroOf,
  heroPicture,
  type Run,
  type Souvenir,
  say,
  souvenirPicture,
} from '@/features/dota-event/event';
import { Choice } from '../../pickers';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Button, Icon, Input, Sheet, Txt } from '../../ui';

export interface Props {
  run: Run;
  onChange: (run: Run) => void;
}

/** A picture of the game, or the first letter where there is none. */
export function Picture({
  url,
  name,
  width,
  height,
}: {
  url: string | null;
  name: string;
  width: number;
  height: number;
}) {
  const colors = useColors();
  const [broken, setBroken] = useState(false);
  return (
    <View
      style={{
        width,
        height,
        borderRadius: 4,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface2,
      }}
    >
      {url && !broken ? (
        <Image
          source={{ uri: url }}
          contentFit="cover"
          accessible={false}
          onError={() => setBroken(true)}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <Txt size="caption" tone="subtle">
          {name[0]}
        </Txt>
      )}
    </View>
  );
}

export function SouvenirPicture({ souvenir }: { souvenir: Souvenir }) {
  const t = useText();
  return <Picture url={souvenirPicture(souvenir)} name={say(souvenir.name, t.language)} width={58} height={42} />;
}

/** Heroes to press, in a row that scrolls sideways. */
export function HeroRow({
  keys,
  chosen,
  full,
  onPress,
}: {
  keys: string[];
  chosen: readonly string[];
  /** Nobody else can be chosen now. */
  full?: boolean;
  onPress: (key: string) => void;
}) {
  const colors = useColors();
  const { format } = useServer();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
        {keys.map(heroOf).map(({ key, name, winRate }) => {
          const open = chosen.includes(key);
          const disabled = full && !open;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityState={{ selected: open, disabled }}
              disabled={disabled}
              onPress={() => onPress(key)}
              style={({ pressed }) => ({
                width: 104,
                borderRadius: 8,
                borderWidth: 2,
                borderColor: open ? colors.brand : colors.border,
                backgroundColor: colors.surface2,
                overflow: 'hidden',
                opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
              })}
            >
              <Image
                source={{ uri: heroPicture(key) }}
                contentFit="cover"
                accessible={false}
                style={{ width: '100%', aspectRatio: 16 / 9 }}
              />
              <View style={{ paddingHorizontal: 8, paddingVertical: 5 }}>
                <Txt size="caption" bold lines={1}>
                  {name}
                </Txt>
                <Txt size="caption" tone="muted">
                  {format.number(winRate)}%
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

export interface Option {
  key: string;
  name: string;
  picture?: ReactNode;
}

/** A button that opens a list with a search in it. */
export function Chooser({
  label,
  shown,
  value,
  options,
  onChoose,
}: {
  label: string;
  /** What the button says, when it is not the label. */
  shown?: string;
  value?: string;
  options: Option[];
  onChoose: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const close = () => {
    setOpen(false);
    setSearch('');
  };
  const asked = search.trim().toLowerCase();
  const found = options.filter(({ name }) => name.toLowerCase().includes(asked));
  return (
    <>
      <Button icon="search" onPress={() => setOpen(true)}>
        {shown ? `${label}: ${shown}` : label}
      </Button>
      <Sheet open={open} close={close} title={label}>
        <Input label={label} value={search} onChangeText={setSearch} />
        {found.map(({ key, name, picture }) => (
          <Choice
            key={key}
            label={name}
            before={picture}
            selected={key === value}
            onPress={() => {
              onChoose(key);
              close();
            }}
          />
        ))}
      </Sheet>
    </>
  );
}

export function HeroChooser({ run, onChange }: Props) {
  const t = useText();
  return (
    <Chooser
      label={t('De_Hero')}
      shown={heroOf(run.hero).name}
      value={run.hero}
      options={heroes.map(({ key, name }) => ({
        key,
        name,
        picture: <Picture url={heroPicture(key)} name={name} width={56} height={32} />,
      }))}
      onChoose={(hero) => onChange({ ...run, hero })}
    />
  );
}

/** A number with a button to make it smaller and one to make it bigger. */
export function Count({
  label,
  value,
  least,
  most,
  onChange,
}: {
  label: string;
  value: number;
  least: number;
  most: number;
  onChange: (value: number) => void;
}) {
  const t = useText();
  const colors = useColors();
  const button = (name: string, by: 1 | -1) => {
    const off = value + by < least || value + by > most;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${label}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(value + by)}
        style={{
          width: 48,
          height: 48,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: off ? 0.35 : 1,
        }}
      >
        <Icon name={by > 0 ? 'plus' : 'minus'} />
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Txt size="small" tone="muted" style={{ flex: 1 }}>
        {label}
      </Txt>
      {button(t('De_Fewer'), -1)}
      <Txt bold style={{ width: 36, textAlign: 'center' }}>
        {String(value)}
      </Txt>
      {button(t('De_MoreOf'), 1)}
    </View>
  );
}
