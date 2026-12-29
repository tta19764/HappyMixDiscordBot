import { Image } from 'expo-image';
import { createContext, type ReactNode, use, useState } from 'react';
import { type DimensionValue, Pressable, ScrollView, type StyleProp, View, type ViewStyle } from 'react-native';
import type { IconName } from '@/components/icons';
import { whyMore } from '@/features/dota-event/advice';
import { counted } from '@/features/dota-event/assembly';
import {
  type Changed,
  firstFilter,
  type Hero,
  heroesFor,
  heroOf,
  heroPicture,
  item,
  itemPicture,
  type Kind,
  kinds,
  type Run,
  type Souvenir,
  say,
  souvenirOf,
  souvenirPicture,
} from '@/features/dota-event/event';
import { Choice } from '../../pickers';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Button, Empty, Icon, IconButton, Input, Segments, Sheet, Toggle, Txt } from '../../ui';

export interface Props {
  run: Run;
  onChange: (run: Run) => void;
}

export interface HeroProps extends Props {
  hero: Hero;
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

export function SouvenirPicture({ souvenir, width = 58 }: { souvenir: Souvenir; width?: number }) {
  const t = useText();
  return (
    <Picture
      url={souvenirPicture(souvenir)}
      name={say(souvenir.name, t.language)}
      width={width}
      height={Math.round(width * 0.72)}
    />
  );
}

/** Why a thing is more frequent than usual: the souvenirs that made it so. */
export function Raised({ thing }: { thing: Changed & { share: number } }) {
  const t = useText();
  const why = whyMore(thing, t, t.language);
  return (
    why && (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <SouvenirPicture souvenir={souvenirOf(thing.by?.[0] ?? '')} width={34} />
        <Txt size="small" tone="mint" style={{ flex: 1 }}>
          {why}
        </Txt>
      </View>
    )
  );
}

/** A hero to press, with how often their runs were won. */
export function HeroCard({
  hero,
  chosen,
  disabled,
  width = 104,
  onPress,
}: {
  hero: string;
  chosen: boolean;
  disabled?: boolean;
  width?: DimensionValue;
  onPress: () => void;
}) {
  const colors = useColors();
  const { format } = useServer();
  const { name, winRate } = heroOf(hero);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width,
        borderRadius: 8,
        borderWidth: 2,
        borderColor: chosen ? colors.brand : colors.border,
        backgroundColor: colors.surface2,
        overflow: 'hidden',
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}
    >
      <Image
        source={{ uri: heroPicture(hero) }}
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
}

/** Heroes to press, in a row that scrolls sideways. */
export const HeroRow = ({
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
}) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}>
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
      {keys.map((key) => (
        <HeroCard
          key={key}
          hero={key}
          chosen={chosen.includes(key)}
          disabled={full && !chosen.includes(key)}
          onPress={() => onPress(key)}
        />
      ))}
    </View>
  </ScrollView>
);

export interface Option {
  key: string;
  name: string;
  hint?: string;
  picture?: ReactNode;
  after?: ReactNode;
}

/** A button that opens a list with a search in it. */
export function Chooser({
  label,
  shown,
  icon = 'search',
  title = label,
  lead,
  find,
  chosen = [],
  options,
  many,
  onChoose,
}: {
  label: string;
  /** What the button says after the label. */
  shown?: string;
  icon?: IconName;
  title?: string;
  lead?: string;
  /** What the search is for. */
  find: string;
  chosen?: readonly string[];
  /** What fits the search. */
  options: (search: string) => Option[];
  /** Stays open to choose several. */
  many?: boolean;
  onChoose: (key: string) => void;
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const close = () => {
    setOpen(false);
    setSearch('');
  };
  const found = open ? options(search) : [];
  return (
    <>
      <Button icon={icon} onPress={() => setOpen(true)}>
        {shown ? `${label}: ${shown}` : label}
      </Button>
      <Sheet open={open} close={close} title={title}>
        {lead && (
          <Txt size="small" tone="muted">
            {lead}
          </Txt>
        )}
        <Input label={find} value={search} onChangeText={setSearch} />
        {found.length === 0 && <Empty title={t('De_NoArena')} body={t('De_NoArenaBody')} />}
        {found.map(({ key, name, hint, picture, after }) => (
          <Choice
            key={key}
            label={name}
            hint={hint}
            before={picture}
            after={after}
            selected={chosen.includes(key)}
            onPress={() => {
              onChoose(key);
              if (!many) close();
            }}
          />
        ))}
      </Sheet>
    </>
  );
}

export const HeroPicture = ({ hero, width = 56 }: { hero: string; width?: number }) => (
  <Picture url={heroPicture(hero)} name={heroOf(hero).name} width={width} height={Math.round((width * 9) / 16)} />
);

export function ItemPicture({ item: key, width = 44 }: { item: string; width?: number }) {
  const t = useText();
  return (
    <Picture
      url={itemPicture(key)}
      name={say(item(key).name, t.language)}
      width={width}
      height={Math.round(width * 0.73)}
    />
  );
}

/** Opens the window about an item, from wherever it is shown. */
export const ShowItem = createContext<(key: string) => void>(() => {});

/** An item to press: its picture, or what is inside. */
export function ItemButton({
  item: key,
  label,
  style,
  children,
}: {
  item: string;
  /** What is told about it beside its name. */
  label?: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const t = useText();
  const show = use(ShowItem);
  const name = say(item(key).name, t.language);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={children ? [name, label].filter(Boolean).join('. ') : t('De_AboutItem', name)}
      hitSlop={children ? undefined : 6}
      onPress={() => show(key)}
      style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }, style]}
    >
      {children ?? <ItemPicture item={key} />}
    </Pressable>
  );
}

/** What an item is built of, as pictures to press. */
export const PartsOf = ({ item: key }: { item: string }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 7, rowGap: 12 }}>
    {counted(item(key).parts).map(({ key: part, count }, index) => (
      <View key={part} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        {index > 0 && <Txt tone="subtle">+</Txt>}
        <ItemButton item={part} />
        {count > 1 && (
          <Txt size="caption" tone="subtle">
            ×{count}
          </Txt>
        )}
      </View>
    ))}
  </View>
);

/** Portraits of the heroes, found by name, by an item of the build, by kind or by price. */
export function HeroChooser({ run, onChange }: Props) {
  const t = useText();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState(firstFilter);
  const found = open ? heroesFor(filter, run.level) : [];
  const close = () => {
    setOpen(false);
    setFilter({ ...filter, search: '' });
  };
  return (
    <>
      <Button icon="search" onPress={() => setOpen(true)}>
        {t('De_OtherHero')}
      </Button>
      <Sheet open={open} close={close} title={t('De_OtherHero')}>
        <Input
          label={t('De_FindHero')}
          value={filter.search}
          onChangeText={(search) => setFilter({ ...filter, search })}
        />
        <Segments
          value={filter.kind}
          options={[
            { value: 'all' as const, label: t('De_KindAll') },
            ...(Object.keys(kinds) as Kind[]).map((kind) => ({ value: kind, label: t(kinds[kind]) })),
          ]}
          onChange={(kind) => setFilter({ ...filter, kind })}
        />
        <Toggle label={t('De_Free')} value={filter.free} onChange={(free) => setFilter({ ...filter, free })} />
        {found.length === 0 ? (
          <Empty title={t('De_NoHero')} body={t('De_NoHeroBody')} />
        ) : (
          <Txt size="caption" tone="subtle">
            {t('De_HeroesHint')}
          </Txt>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {found.map(({ key }) => (
            <HeroCard
              key={key}
              hero={key}
              chosen={run.hero === key}
              width="31%"
              onPress={() => {
                onChange({ ...run, hero: key });
                close();
              }}
            />
          ))}
        </View>
      </Sheet>
    </>
  );
}

/** A price in the event's gold. */
export function Gold({ value, was }: { value: number; was?: number }) {
  const colors = useColors();
  const { format } = useServer();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {was !== undefined && (
        <Txt size="small" tone="subtle" style={{ textDecorationLine: 'line-through' }}>
          {format.number(was)}
        </Txt>
      )}
      <Icon name="coin" size={16} color={colors.warn} />
      <Txt bold>{format.number(value)}</Txt>
    </View>
  );
}

/** Points for upgrades. */
export function Points({ value }: { value: number }) {
  const t = useText();
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name="points" size={16} color={colors.violet} />
      <Txt size="small" bold>
        {t.count('De_Points', value)}
      </Txt>
    </View>
  );
}

/** Marks something as already there. */
export function Have({ name, onPress }: { name: string; onPress: () => void }) {
  const t = useText();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('De_Have')}: ${name}`}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        backgroundColor: pressed ? colors.surface2 : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <Icon name="check" color={colors.muted} />
    </Pressable>
  );
}

/** Something one has: a picture, a name and a button to take it away. */
export function Own({
  picture,
  name,
  hint,
  note,
  onDrop,
}: {
  picture?: ReactNode;
  name: string;
  hint?: string;
  note?: string | null;
  onDrop: () => void;
}) {
  const t = useText();
  const colors = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingLeft: 10,
        paddingVertical: 4,
        borderRadius: 8,
        backgroundColor: colors.mintTint,
      }}
    >
      {picture}
      <View style={{ flex: 1 }}>
        <Txt size="small" bold>
          {name}
        </Txt>
        {hint && (
          <Txt size="caption" tone="muted">
            {hint}
          </Txt>
        )}
        {note && <Txt size="caption">{note}</Txt>}
      </View>
      <IconButton icon="close" label={t('De_TeamRemove', name)} onPress={onDrop} />
    </View>
  );
}
