import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '@/components/icons';
import { listNeeds } from '@/home/listNeeds';
import { outsideBar } from '@/shell/bar';
import { useBar, useWaiting } from '../../../src/bar';
import { caught } from '../../../src/Catch';
import { useServer, useText } from '../../../src/server';
import { useColors } from '../../../src/theme';
import { Icon } from '../../../src/ui';

export default function TabsLayout() {
  const t = useText();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { queries } = useServer();
  const { data: needs } = useQuery(queries.needs);
  const { areas, pages, ready } = useBar();
  const waitingOn = useWaiting();
  const atHome = needs ? listNeeds(needs).length : 0;
  // Home already counts what needs an answer, so More tells only of the rest.
  const inMore = outsideBar(areas, pages)
    .flatMap((area) => area.pages)
    .filter((page) => page.icon !== 'events' && page.icon !== 'votes')
    .reduce((sum, page) => sum + waitingOn(page), 0);
  const tabs: { name: string; title: string; icon: IconName; count: number }[] = [
    { name: 'index', title: t('Area_Home'), icon: 'home', count: atHome },
    ...pages.map((page, at) => ({
      name: `place${at + 1}`,
      title: ready ? t(page.short) : '',
      icon: page.icon,
      count: ready ? waitingOn(page) : 0,
    })),
    { name: 'more', title: t('Area_More'), icon: 'more', count: inMore },
  ];
  return (
    <Tabs
      screenLayout={caught}
      screenOptions={{
        headerShown: false,
        // The next page comes from the side its button is on.
        animation: still ? 'none' : 'shift',
        tabBarActiveTintColor: colors.mint,
        tabBarInactiveTintColor: colors.subtle,
        tabBarStyle: {
          height: 58 + insets.bottom,
          paddingTop: 4,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarBadgeStyle: { backgroundColor: colors.warn, color: colors.bg },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      {tabs.map(({ name, title, icon, count }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarLabel: ({ color }) => (
              // Long names, such as "Киберспорт", get smaller instead of losing their end.
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.2}
                style={{
                  alignSelf: 'stretch',
                  color,
                  fontSize: 11,
                  fontWeight: '500',
                  lineHeight: 15,
                  textAlign: 'center',
                }}
              >
                {title}
              </Text>
            ),
            tabBarIcon: ({ color }) =>
              ready || name === 'index' || name === 'more' ? (
                <Icon name={icon} color={color as string} size={22} />
              ) : null,
            tabBarBadge: count > 0 ? count : undefined,
          }}
        />
      ))}
    </Tabs>
  );
}
