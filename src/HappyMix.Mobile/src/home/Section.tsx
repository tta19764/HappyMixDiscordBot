import type { UseQueryResult } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useText } from '../server';
import type { TextKey } from '../text';
import { Loaded, Txt } from '../ui';

/** A block with nothing to show takes no place. */
export function Section<D>({
  title,
  link,
  query,
  isEmpty,
  children,
}: {
  title: TextKey;
  /** Where all of it is. */
  link?: [TextKey, Href];
  query: UseQueryResult<D>;
  isEmpty: (data: D) => boolean;
  children: (data: D) => ReactNode;
}) {
  const t = useText();
  if (query.data !== undefined && isEmpty(query.data)) return null;
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Txt size="heading" style={{ flex: 1 }}>
          {t(title)}
        </Txt>
        {link && (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(link[1])}
            style={{ minHeight: 40, justifyContent: 'center' }}
          >
            <Txt size="small" tone="muted">
              {t(link[0])}
            </Txt>
          </Pressable>
        )}
      </View>
      <Loaded query={query}>{children}</Loaded>
    </View>
  );
}
