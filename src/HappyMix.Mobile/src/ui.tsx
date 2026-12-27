import { Image } from 'expo-image';
import { type Href, router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import {
  Children,
  type ComponentRef,
  createContext,
  type ReactElement,
  type ReactNode,
  use,
  useCallback,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  type StyleProp,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { type IconName, isRole, type RoleIcon, type Shape, shapes } from '@/components/icons';
import { headers } from './api';
import { BadgeIcon, Frame, fonts, Moves, nameMoves, Plate, useNameColor, useWorn } from './looks';
import { Coming, Scene } from './Scene';
import { useServer, useText } from './server';
import { useSettings } from './session';
import { type Colors, colorOf, useColors } from './theme';

export type Tone = 'plain' | 'good' | 'warn' | 'bad' | 'info';

export const toneColor = (colors: Colors, tone: Tone) =>
  ({ plain: colors.muted, good: colors.mint, warn: colors.warn, bad: colors.danger, info: colors.sky })[tone];

const sizes = {
  title: { fontSize: 24, lineHeight: 32, fontWeight: '600' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 19 },
  caption: { fontSize: 12.5, lineHeight: 17 },
} as const satisfies Record<string, TextStyle>;

export function Txt({
  size = 'body',
  tone = 'text',
  bold,
  style,
  lines,
  selectable,
  children,
}: {
  size?: keyof typeof sizes;
  tone?: keyof Colors;
  bold?: boolean;
  style?: StyleProp<TextStyle>;
  lines?: number;
  selectable?: boolean;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Text
      numberOfLines={lines}
      selectable={selectable}
      accessibilityRole={size === 'title' || size === 'heading' ? 'header' : undefined}
      style={[sizes[size], { color: colors[tone] }, bold && { fontWeight: '600' }, style]}
    >
      {children}
    </Text>
  );
}

const roles: Record<RoleIcon, number> = {
  pos1: require('../../HappyMix.Web/src/assets/roles/pos1.png'),
  pos2: require('../../HappyMix.Web/src/assets/roles/pos2.png'),
  pos3: require('../../HappyMix.Web/src/assets/roles/pos3.png'),
  pos4: require('../../HappyMix.Web/src/assets/roles/pos4.png'),
  pos5: require('../../HappyMix.Web/src/assets/roles/pos5.png'),
};

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const colors = useColors();
  if (isRole(name))
    return (
      <Image
        source={roles[name]}
        tintColor={color ?? colors.text}
        accessible={false}
        style={{ width: size, height: size }}
      />
    );
  return (
    <Svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color ?? colors.text} strokeWidth={1.75}>
      {(shapes[name] as Shape[]).map((shape) => {
        const path = typeof shape === 'string' ? shape : shape[0];
        return <Path key={path} d={path} strokeLinecap="square" strokeLinejoin="miter" />;
      })}
    </Svg>
  );
}

export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const colors = useColors();
  return (
    <View
      style={[
        { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 16 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Button({
  children,
  onPress,
  kind = 'plain',
  selected,
  busy,
  disabled,
  icon,
  style,
}: {
  children: string;
  onPress: () => void;
  kind?: 'plain' | 'primary' | 'quiet' | 'danger';
  selected?: boolean;
  busy?: boolean;
  disabled?: boolean;
  /** One of our icons, or a picture. */
  icon?: IconName | ReactElement;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const ink = selected
    ? colors.mint
    : { plain: colors.text, primary: colors.brandInk, quiet: colors.muted, danger: colors.danger }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, busy, disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 46,
          paddingHorizontal: 16,
          borderRadius: 8,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'center',
          borderColor: selected ? colors.mint : kind === 'plain' ? colors.borderStrong : 'transparent',
          backgroundColor: selected ? colors.mintTint : kind === 'primary' ? colors.brand : 'transparent',
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : typeof icon === 'string' ? (
        <Icon name={icon} color={ink} size={18} />
      ) : (
        icon
      )}
      <Text style={[sizes.body, { color: ink, fontWeight: '500', flexShrink: 1 }]}>{children}</Text>
    </Pressable>
  );
}

export function Badge({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) {
  const colors = useColors();
  const [ink, fill] = {
    plain: [colors.muted, colors.surface2],
    good: [colors.mint, colors.mintTint],
    warn: [colors.warn, colors.warnTint],
    bad: [colors.danger, colors.dangerTint],
    info: [colors.sky, colors.surface2],
  }[tone] as [string, string];
  return (
    <View
      style={{
        backgroundColor: fill,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={[sizes.caption, { color: ink, fontWeight: '500' }]}>{children}</Text>
    </View>
  );
}

const initials = (name: string) =>
  name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase() || '?';

/** Where a picture is. Those the server keeps itself are only for people who are signed in. */
export function useSource(url: string | null | undefined) {
  const { site } = useSettings();
  if (!url) return undefined;
  return url.startsWith('/') ? { uri: `${site}${url}`, headers: headers() } : { uri: url };
}

/** A picture, or initials on a colour, in the frame the person wears. The name is next to it as text. */
export function Picture(props: { id: string; name: string; url?: string | null; size?: number; square?: boolean }) {
  const { id, size = 32, square } = props;
  const frame = useWorn(id)?.frame;
  if (!frame || square) return <Bare {...props} />;
  return (
    <View style={{ width: size, height: size }}>
      <Bare {...props} />
      <Frame look={frame} size={size} />
    </View>
  );
}

interface NameProps {
  id: string;
  after?: string;
  lines?: number;
  size?: keyof typeof sizes;
  bold?: boolean;
}

/** Someone's name in the colours and the font, on the plate and with the badge they wear. */
export function PersonName(props: NameProps) {
  if (!nameMoves(useWorn(props.id))) return <DressedName {...props} />;
  return (
    <Moves style={{ flexShrink: 1 }}>
      <DressedName {...props} />
    </Moves>
  );
}

function DressedName({ id, after = '', lines = 1, size = 'body', bold }: NameProps) {
  const { person } = useServer();
  const { name } = person(id);
  const worn = useWorn(id);
  const colorAt = useNameColor(worn?.name, !!worn?.plate);
  const letters = Array.from(name);
  const text = (
    <Txt lines={lines} size={size} bold={bold} style={{ flexShrink: 1 }}>
      <Text style={worn?.font ? fonts[worn.font] : undefined}>
        {colorAt
          ? letters.map((letter, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a letter is only known by its place.
              <Text key={index} style={{ color: colorAt(index / Math.max(1, letters.length - 1)) }}>
                {letter}
              </Text>
            ))
          : name}
      </Text>
      {after}
    </Txt>
  );
  if (!worn?.badge && !worn?.plate) return text;
  return (
    <View style={{ flexDirection: 'row' }}>
      <Plate look={worn.plate}>
        <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {text}
          {worn.badge && <BadgeIcon look={worn.badge} size={sizes[size].fontSize * 1.1} />}
        </View>
      </Plate>
    </View>
  );
}

/** Initials stand in when there is no picture or it doesn't load. */
function Bare({
  id,
  name,
  url,
  size = 32,
  square,
}: {
  id: string;
  name: string;
  url?: string | null;
  size?: number;
  square?: boolean;
}) {
  const colors = useColors();
  const [broken, setBroken] = useState<string>();
  const source = useSource(url);
  const shape = { width: size, height: size, borderRadius: square ? size / 4 : size / 2 };
  if (url && broken !== url)
    return <Image source={source} style={shape} onError={() => setBroken(url)} accessible={false} contentFit="cover" />;
  return (
    <View
      style={[shape, { backgroundColor: colorOf(colors, id), alignItems: 'center', justifyContent: 'center' }]}
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={{ color: colors.bg, fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

export function Avatars({ ids, most = 4 }: { ids: string[]; most?: number }) {
  const { person } = useServer();
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row' }}>
      {ids.slice(0, most).map((id, index) => (
        <View
          key={id}
          style={{ marginLeft: index ? -8 : 0, borderWidth: 2, borderColor: colors.surface, borderRadius: 16 }}
        >
          <Picture id={id} name={person(id).name} url={person(id).avatarUrl} size={26} />
        </View>
      ))}
    </View>
  );
}

export function Bar({ value, good }: { value: number; good?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' }}>
      <View
        style={{
          height: 6,
          width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`,
          backgroundColor: good ? colors.mint : colors.borderStrong,
        }}
      />
    </View>
  );
}

export function Segments<V extends string>({
  value,
  onChange,
  options,
}: {
  value: V | undefined;
  onChange: (value: V) => void;
  options: { value: V; label: string; icon?: IconName | ReactElement; dot?: string }[];
}) {
  const colors = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
      <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 7,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: selected ? colors.borderStrong : colors.border,
                backgroundColor: selected ? colors.surface2 : 'transparent',
              }}
            >
              {typeof option.icon === 'string' ? (
                <Icon name={option.icon} size={18} color={selected ? colors.text : colors.muted} />
              ) : (
                option.icon
              )}
              {option.dot && <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: option.dot }} />}
              <Txt size="small" tone={selected ? 'text' : 'muted'} bold={selected}>
                {option.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** Scrolls the screen to one of its parts. */
export const ScrollTo = createContext<(part: ComponentRef<typeof View>) => void>(() => {});

/** A scrolling screen; pulling it down loads it again. */
export function Screen({
  onRefresh,
  footer,
  children,
}: {
  onRefresh?: () => Promise<unknown>;
  /** Stays in reach under what scrolls. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const scrollTo = useCallback((part: ComponentRef<typeof View>) => {
    if (content.current)
      part.measureLayout(content.current, (_, y) =>
        scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: true }),
      );
  }, []);
  const refresh = () => {
    setBusy(true);
    void onRefresh?.().finally(() => setBusy(false));
  };
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1, backgroundColor: colors.bg }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh && (
            <RefreshControl
              refreshing={busy}
              onRefresh={refresh}
              colors={[colors.mint]}
              progressBackgroundColor={colors.surface}
            />
          )
        }
      >
        <View
          ref={content}
          collapsable={false}
          style={{
            padding: 16,
            paddingTop: insets.top + 16,
            paddingBottom: footer ? 24 : insets.bottom + 32,
            gap: 16,
          }}
        >
          <ScrollTo value={scrollTo}>{children}</ScrollTo>
        </View>
      </ScrollView>
      {footer && (
        <View
          style={{
            padding: 16,
            paddingBottom: insets.bottom + 16,
            gap: 10,
            borderTopWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** What a query brought, a spinner until then, or a way to try again. Old data stays when loading it again fails. */
export function Loaded<D>({
  query,
  children,
}: {
  query: { data: D | undefined; isError: boolean; error: Error | null; refetch: () => Promise<unknown> };
  children: (data: D) => ReactNode;
}) {
  const t = useText();
  if (query.data !== undefined) return children(query.data);
  if (query.isError)
    return (
      <Card style={{ gap: 12 }}>
        <Txt tone="muted">{query.error?.message || t('Error_Block')}</Txt>
        <Button icon="refresh" onPress={() => void query.refetch()}>
          {t('Error_Retry')}
        </Button>
      </Card>
    );
  return <Coming />;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <Scene width={84} times={4} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt bold>{title}</Txt>
        {body && (
          <Txt size="small" tone="muted">
            {body}
          </Txt>
        )}
      </View>
    </Card>
  );
}

/** Rows of a card with a line between them. */
export function Rows({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <Card style={{ padding: 0 }}>
      {Children.toArray(children).map((row, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the row inside has its own key.
        <View key={index} style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.border }}>
          {row}
        </View>
      ))}
    </Card>
  );
}

/** A card with a title and, at its end, something to do. */
export function Section({
  title,
  icon,
  aside,
  children,
}: {
  title: string;
  icon?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon}
        <Txt size="heading" style={{ flex: 1 }}>
          {title}
        </Txt>
        {aside}
      </View>
      {children}
    </Card>
  );
}

/** Someone, whose page opens when pressed. */
export function PersonRow({ id, note, children }: { id: string; note?: string; children?: ReactNode }) {
  const t = useText();
  const { person, session } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 44 }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/person/[id]', params: { id } })}
        style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center' }}
      >
        <Picture id={id} name={name} url={avatarUrl} size={36} />
        <View style={{ flex: 1 }}>
          <PersonName id={id} after={id === session.userId ? ` (${t('Plan_You')})` : ''} />
          {note ? (
            <Txt size="small" tone="subtle">
              {note}
            </Txt>
          ) : null}
        </View>
      </Pressable>
      {children}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: disabled ? 0.25 : 1,
        width: 44,
        height: 44,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surface2 : 'transparent',
      })}
    >
      <Icon name={icon} color={colors.muted} />
    </Pressable>
  );
}

export interface Action {
  label: string;
  icon: IconName;
  onPress: () => void;
  danger?: boolean;
}

/** The less common actions of a row. */
export function Menu({ label, actions }: { label: string; actions: Action[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="more" label={label} onPress={() => setOpen(true)} />
      <Sheet open={open} close={() => setOpen(false)} title={label}>
        {actions.map((action) => (
          <Button
            key={action.label}
            icon={action.icon}
            kind={action.danger ? 'danger' : 'plain'}
            onPress={() => {
              setOpen(false);
              action.onPress();
            }}
          >
            {action.label}
          </Button>
        ))}
      </Sheet>
    </>
  );
}

/** Asks before something that can't be taken back. */
export function Confirm({
  open,
  close,
  title,
  body,
  action,
  busy,
  onConfirm,
}: {
  open: boolean;
  close: () => void;
  title: string;
  body: string;
  action: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  const t = useText();
  return (
    <Sheet open={open} close={close} title={title}>
      <Txt tone="muted">{body}</Txt>
      <Button kind="danger" busy={busy} onPress={onConfirm}>
        {action}
      </Button>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Sheet>
  );
}

export function Input({ label, hint, style, ...input }: { label: string; hint?: string } & TextInputProps) {
  const colors = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Txt size="small" bold>
        {label}
      </Txt>
      <TextInput
        accessibilityLabel={label}
        autoCorrect={false}
        placeholderTextColor={colors.subtle}
        selectionColor={colors.mint}
        {...input}
        style={[
          sizes.body,
          {
            color: colors.text,
            minHeight: 48,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: colors.borderStrong,
            backgroundColor: colors.bg,
            textAlignVertical: input.multiline ? 'top' : 'center',
          },
          style,
        ]}
      />
      {hint && (
        <Txt size="caption" tone="subtle">
          {hint}
        </Txt>
      )}
    </View>
  );
}

export function Toggle({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ flex: 1 }}>
        <Txt>{label}</Txt>
        {hint && (
          <Txt size="small" tone="subtle">
            {hint}
          </Txt>
        )}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.mint, false: colors.borderStrong }}
        thumbColor={colors.text}
      />
    </View>
  );
}

/** A value with a button to go lower and one to go higher; a side without an action is off. */
export function Stepper({
  label,
  shown,
  less,
  more,
}: {
  label: string;
  shown: string;
  less?: () => void;
  more?: () => void;
}) {
  const t = useText();
  const colors = useColors();
  const button = (name: string, sign: string, press?: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${name}`}
      accessibilityState={{ disabled: !press }}
      disabled={!press}
      onPress={press}
      style={{
        width: 48,
        height: 48,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: press ? 1 : 0.35,
      }}
    >
      <Txt size="heading">{sign}</Txt>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Txt tone="muted" style={{ flex: 1 }}>
        {label}
      </Txt>
      {button(t('Mobile_Earlier'), '−', less)}
      <Txt bold style={{ width: 56, textAlign: 'center' }}>
        {shown}
      </Txt>
      {button(t('Mobile_Later'), '+', more)}
    </View>
  );
}

/** What is known about something, line by line; a fact without a value is left out. */
export function Facts({
  facts,
}: {
  facts: [label: string, value: string | null | undefined | false, picture?: ReactNode][];
}) {
  return (
    <View style={{ gap: 6 }}>
      {facts.map(
        ([label, value, picture]) =>
          value && (
            <View key={label} style={{ flexDirection: 'row', alignItems: picture ? 'center' : undefined, gap: 12 }}>
              <Txt size="small" tone="subtle" style={{ width: 120 }}>
                {label}
              </Txt>
              <Txt size="small" style={{ flex: 1 }}>
                {value}
              </Txt>
              {picture}
            </View>
          ),
      )}
    </View>
  );
}

/** Opens a page of this server on the site. */
export function SiteButton({
  path,
  children,
  icon = 'external',
  style,
}: {
  path: string;
  children: string;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const { site } = useSettings();
  const { server } = useServer();
  return (
    <Button icon={icon} style={style} onPress={() => void openBrowserAsync(`${site}/app/servers/${server.id}/${path}`)}>
      {children}
    </Button>
  );
}

/** Whether the page is one of the bar at the bottom: there is nothing to go back to. */
export const InBar = createContext(false);

export function BackButton({ to }: { to: Href }) {
  const t = useText();
  if (use(InBar)) return null;
  return (
    <Button
      kind="quiet"
      icon="previous"
      style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
      onPress={() => (router.canGoBack() ? router.back() : router.replace(to))}
    >
      {t('Plan_Back')}
    </Button>
  );
}

/** A panel from the bottom of the screen. */
export function Sheet({
  open,
  close,
  title,
  step,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  /** Another one starts at the top again. */
  step?: number;
  children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}
          onPress={close}
          accessibilityLabel={title}
          importantForAccessibility="no"
        />
        <View
          style={{
            maxHeight: '85%',
            backgroundColor: colors.surface,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
          }}
        >
          <ScrollView
            key={step}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 14 }}
          >
            <Txt size="heading">{title}</Txt>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      <Toast place={{ top: insets.top + 16 }} />
    </Modal>
  );
}

interface Message {
  text: string;
  bad?: boolean;
  undo?: () => void;
}
const Toasts = createContext<(message?: Message) => void>(() => {});
const Shown = createContext<Message | undefined>(undefined);
export const useToast = () => use(Toasts);

/** One short message above the tabs; a new one takes its place. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<Message>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((next?: Message) => {
    clearTimeout(timer.current);
    setMessage(next);
    if (next) timer.current = setTimeout(() => setMessage(undefined), next.undo ? 6000 : 4000);
  }, []);
  return (
    <Toasts value={show}>
      <Shown value={message}>
        {children}
        <Toast place={{ bottom: insets.bottom + 72 }} />
      </Shown>
    </Toasts>
  );
}

/** The message; an open panel covers the screen's own, so it shows one too. */
function Toast({ place }: { place: ViewStyle }) {
  const t = useText();
  const colors = useColors();
  const message = use(Shown);
  const show = useToast();
  if (!message) return null;
  const { undo } = message;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        {
          position: 'absolute',
          left: 16,
          right: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 16,
          minHeight: 50,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: message.bad ? colors.danger : colors.borderStrong,
          backgroundColor: colors.surface2,
        },
        place,
      ]}
    >
      <Txt size="small" style={{ flex: 1, paddingVertical: 12 }}>
        {message.text}
      </Txt>
      {undo && (
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => {
            show(undefined);
            undo();
          }}
        >
          <Txt size="small" tone="mint" bold>
            {t('Undo')}
          </Txt>
        </Pressable>
      )}
    </View>
  );
}
