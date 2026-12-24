import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { visit } from '../pictures';
import { useColors } from '../theme';
import { Button, Card, Icon, Txt } from '../ui';

/** A card that opens when its title is pressed. */
export function Fold({
  title,
  hint,
  aside,
  children,
}: {
  title: string;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
      >
        <View style={{ flex: 1 }}>
          <Txt bold>{title}</Txt>
          {hint && (
            <Txt size="small" tone="subtle">
              {hint}
            </Txt>
          )}
        </View>
        {aside}
        <Icon name={open ? 'up' : 'chevron'} size={16} color={colors.subtle} />
      </Pressable>
      {open && children}
    </Card>
  );
}

export const Warning = ({ children }: { children: string }) => (
  <Card>
    <Txt tone="warn">{children}</Txt>
  </Card>
);

/** Lines with a dot in front. */
export const Dots = ({ texts }: { texts: string[] }) => (
  <View style={{ gap: 6 }}>
    {texts.map((text) => (
      <View key={text} style={{ flexDirection: 'row', gap: 8 }}>
        <Txt size="small" tone="subtle">
          •
        </Txt>
        <Txt size="small" tone="muted" style={{ flex: 1 }}>
          {text}
        </Txt>
      </View>
    ))}
  </View>
);

/** Where facts are from. */
export const SourceLink = ({ url }: { url: string }) => (
  <Button icon="external" onPress={() => visit(url)}>
    {/^https?:\/\/(?:www\.)?([^/]+)/.exec(url)?.[1] ?? url}
  </Button>
);
