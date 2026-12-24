import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { readNotices } from '@/api/generated';
import { noticeIcon } from '@/shell/noticeIcon';
import { useOpen } from '../../src/open';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import { BackButton, Icon, Loaded, Rows, Screen, Txt } from '../../src/ui';

/** The bell of the site: opening it marks everything as seen; what was new stays marked until one leaves. */
export default function Notices() {
  const t = useText();
  const colors = useColors();
  const cache = useQueryClient();
  const { server, queries, format } = useServer();
  const query = useQuery(queries.notices);
  const open = useOpen();
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const { mutate: markRead } = useMutation({
    mutationFn: () => readNotices({ path: { guildId: server.id }, throwOnError: true }),
    onSuccess: () => cache.invalidateQueries({ queryKey: queries.notices.queryKey }),
  });
  const { data } = query;
  useEffect(() => {
    if (!data?.unread) return;
    const ids = data.notices.filter((notice) => notice.unread).map((notice) => notice.id);
    setFresh((before) => new Set([...before, ...ids]));
    markRead();
  }, [data, markRead]);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/" />
      <Txt size="title">{t('Notices')}</Txt>
      <Loaded query={query}>
        {({ notices }) =>
          notices.length === 0 ? (
            <Txt tone="muted">{t('Notices_None')}</Txt>
          ) : (
            <Rows>
              {notices.map((notice) => (
                <Pressable
                  key={notice.id}
                  accessibilityRole={notice.url ? 'link' : undefined}
                  disabled={!notice.url}
                  onPress={() => notice.url && open(notice.url)}
                  style={{ flexDirection: 'row', gap: 12, padding: 14 }}
                >
                  <Icon name={noticeIcon(notice.kind)} color={fresh.has(notice.id) ? colors.warn : colors.subtle} />
                  <View style={{ flex: 1 }}>
                    <Txt size="small">{notice.text}</Txt>
                    <Txt size="caption" tone="subtle">
                      {[format.ago(notice.at), fresh.has(notice.id) && t('Needs_New')].filter(Boolean).join(' · ')}
                    </Txt>
                  </View>
                </Pressable>
              ))}
            </Rows>
          )
        }
      </Loaded>
    </Screen>
  );
}
