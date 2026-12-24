import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { IconName } from '@/components/icons';
import { Badge, Icon, Txt } from './ui';

/** A row that opens something, with its icon, a number and what else belongs at its end. */
export function MenuRow({
  icon,
  before,
  title,
  note,
  count,
  onPress,
  children,
}: {
  icon?: IconName;
  before?: ReactNode;
  title: string;
  note?: string;
  count?: number;
  onPress: () => void;
  children?: ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: children ? 6 : 16 }}>
      <Pressable
        accessibilityRole="link"
        onPress={onPress}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          minHeight: 54,
          padding: 8,
          paddingLeft: 16,
        }}
      >
        {icon ? <Icon name={icon} /> : before}
        <View style={{ flex: 1 }}>
          <Txt>{title}</Txt>
          {note && (
            <Txt size="small" tone="subtle">
              {note}
            </Txt>
          )}
        </View>
        {!!count && (
          <View>
            <Badge tone="warn">{String(count)}</Badge>
          </View>
        )}
        {!children && <Icon name="next" size={16} />}
      </Pressable>
      {children}
    </View>
  );
}
