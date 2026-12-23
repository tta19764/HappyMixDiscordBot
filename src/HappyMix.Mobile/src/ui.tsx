import type { UseQueryResult } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  type StyleProp,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { type IconName, type Shape, shapes } from '@/components/icons';
import { useServer, useText } from './server';
import { type Colors, colorOf, useColors } from './theme';

export type Tone = 'plain' | 'good' | 'warn' | 'bad';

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
  children,
}: {
  size?: keyof typeof sizes;
  tone?: keyof Colors;
  bold?: boolean;
  style?: StyleProp<TextStyle>;
  lines?: number;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Text
      numberOfLines={lines}
      accessibilityRole={size === 'title' || size === 'heading' ? 'header' : undefined}
      style={[sizes[size], { color: colors[tone] }, bold && { fontWeight: '600' }, style]}
    >
      {children}
    </Text>
  );
}

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const colors = useColors();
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
  icon?: IconName;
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
      {busy ? <ActivityIndicator color={ink} /> : icon && <Icon name={icon} color={ink} size={18} />}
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

/** A picture, or initials on a colour when there is none or it doesn't load. The name is next to it as text. */
export function Picture({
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
  const shape = { width: size, height: size, borderRadius: square ? size / 4 : size / 2 };
  if (url && broken !== url)
    return <Image source={url} style={shape} onError={() => setBroken(url)} accessible={false} contentFit="cover" />;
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
  value: V;
  onChange: (value: V) => void;
  options: { value: V; label: string }[];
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
                justifyContent: 'center',
                borderRadius: 8,
                borderWidth: 1,
                borderColor: selected ? colors.borderStrong : colors.border,
                backgroundColor: selected ? colors.surface2 : 'transparent',
              }}
            >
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

/** A scrolling screen; pulling it down loads it again. */
export function Screen({ onRefresh, children }: { onRefresh?: () => Promise<unknown>; children: ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    setBusy(true);
    void onRefresh?.().finally(() => setBusy(false));
  };
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, gap: 16 }}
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
      {children}
    </ScrollView>
  );
}

/** What a query brought, a spinner until then, or a way to try again. Old data stays when loading it again fails. */
export function Loaded<D>({ query, children }: { query: UseQueryResult<D>; children: (data: D) => ReactNode }) {
  const t = useText();
  const colors = useColors();
  if (query.data !== undefined) return children(query.data);
  if (query.isError)
    return (
      <Card style={{ gap: 12 }}>
        <Txt tone="muted">{query.error.message || t('Error_Block')}</Txt>
        <Button icon="refresh" onPress={() => void query.refetch()}>
          {t('Error_Retry')}
        </Button>
      </Card>
    );
  return <ActivityIndicator color={colors.mint} style={{ margin: 32 }} />;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <Card style={{ gap: 4 }}>
      <Txt bold>{title}</Txt>
      {body && (
        <Txt size="small" tone="muted">
          {body}
        </Txt>
      )}
    </Card>
  );
}

/** A panel from the bottom of the screen. */
export function Sheet({
  open,
  close,
  title,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}
        onPress={close}
        accessibilityLabel={title}
        importantForAccessibility="no"
      />
      <View
        style={{ maxHeight: '85%', backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}
      >
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 14 }}>
          <Txt size="heading">{title}</Txt>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

interface Message {
  text: string;
  bad?: boolean;
  undo?: () => void;
}
const Toasts = createContext<(message: Message) => void>(() => {});
export const useToast = () => use(Toasts);

/** One short message above the tabs; a new one takes its place. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useText();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<Message>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((next: Message) => {
    clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(undefined), next.undo ? 6000 : 4000);
  }, []);
  const { undo } = message ?? {};
  return (
    <Toasts value={useMemo(() => show, [show])}>
      {children}
      {message && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: insets.bottom + 72,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 16,
            minHeight: 50,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: message.bad ? colors.danger : colors.borderStrong,
            backgroundColor: colors.surface2,
          }}
        >
          <Txt size="small" style={{ flex: 1, paddingVertical: 12 }}>
            {message.text}
          </Txt>
          {undo && (
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => {
                setMessage(undefined);
                undo();
              }}
            >
              <Txt size="small" tone="mint" bold>
                {t('Undo')}
              </Txt>
            </Pressable>
          )}
        </View>
      )}
    </Toasts>
  );
}
