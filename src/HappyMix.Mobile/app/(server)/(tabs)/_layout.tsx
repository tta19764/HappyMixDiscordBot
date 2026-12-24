import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '@/components/icons';
import { listNeeds } from '@/home/listNeeds';
import { caught } from '../../../src/Catch';
import { useServer, useText } from '../../../src/server';
import type { TextKey } from '../../../src/text';
import { useColors } from '../../../src/theme';
import { Icon } from '../../../src/ui';

const tabs: [name: string, title: TextKey, icon: IconName][] = [
  ['index', 'Area_Home', 'home'],
  ['events', 'Events', 'events'],
  ['votes', 'Polls_Title', 'votes'],
  ['hours', 'Mobile_Hours', 'availability'],
  ['more', 'Area_More', 'more'],
];

export default function TabsLayout() {
  const t = useText();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { queries } = useServer();
  const { data: needs } = useQuery(queries.needs);
  const waiting = needs ? listNeeds(needs).length : 0;
  return (
    <Tabs
      screenLayout={caught}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.mint,
        tabBarInactiveTintColor: colors.subtle,
        tabBarStyle: {
          height: 58 + insets.bottom,
          paddingTop: 4,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: { fontSize: 11, lineHeight: 15 },
        tabBarBadgeStyle: { backgroundColor: colors.warn, color: colors.bg },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: t(title),
            tabBarIcon: ({ color }) => <Icon name={icon} color={color as string} size={22} />,
            tabBarBadge: name === 'index' && waiting > 0 ? waiting : undefined,
          }}
        />
      ))}
    </Tabs>
  );
}
