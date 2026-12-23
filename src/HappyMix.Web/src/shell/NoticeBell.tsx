import { Popover } from '@base-ui/react/popover';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { readNotices } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { menuPopup } from '@/components/menu';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from './ServerContext';

const icons: [prefix: string, icon: IconName][] = [
  ['Newcomer', 'newcomer'],
  ['Event', 'events'],
  ['Group', 'groups'],
  ['Poll', 'votes'],
  ['Clip', 'clips'],
  ['BirthdayToday', 'cake'],
  ['TitleWon', 'trophy'],
  ['MatchStarted', 'shield'],
  ['PostFailed', 'logs'],
];
const iconOf = (kind: string) => icons.find(([prefix]) => kind.startsWith(prefix))?.[1] ?? 'bell';

/** The bell: opening it marks everything as seen; what was new stays marked until it closes. */
export function NoticeBell({ className, align = 'end' }: { className?: string; align?: 'start' | 'end' }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const cache = useQueryClient();
  const { data } = useQuery(queries.notices);
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const { mutate: markRead } = useMutation({
    mutationFn: () => readNotices({ path: { guildId: server.id }, throwOnError: true }),
    onSuccess: () => cache.invalidateQueries({ queryKey: queries.notices.queryKey }),
  });
  const [open, setOpen] = useState(false);
  const unread = data?.unread ?? 0;
  const label = unread > 0 ? t.count('Notices_New', unread) : t('Notices');
  return (
    <Popover.Root
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        setFresh(new Set(open ? data?.notices.filter((notice) => notice.unread).map((notice) => notice.id) : []));
        if (open && unread > 0) markRead();
      }}
    >
      <Popover.Trigger
        render={
          <IconButton label={label} className={className}>
            <Icon name="bell" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4.5 rounded-full bg-warn px-1 text-center text-[0.6875rem]/4.5 font-semibold text-bg">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </IconButton>
        }
      />
      <Popover.Portal>
        <Popover.Positioner align={align} sideOffset={6} collisionPadding={8} className="z-50">
          <Popover.Popup className={cn(menuPopup, 'w-90 max-w-[calc(100vw-1rem)] p-0')}>
            <Popover.Title className="border-b border-border px-4 py-3 text-small font-semibold">
              {t('Notices')}
            </Popover.Title>
            {data?.notices.length ? (
              <ul className="max-h-[60dvh] overflow-y-auto overscroll-contain p-1.5">
                {data.notices.map((notice) => (
                  <li key={notice.id}>
                    <AppLink
                      onClick={() => setOpen(false)}
                      href={notice.url ?? '#'}
                      className="icon-host flex gap-3 rounded-control px-2.5 py-2.5 text-small hover:bg-hover"
                    >
                      <Icon
                        name={iconOf(notice.kind)}
                        className={fresh.has(notice.id) ? 'text-warn' : 'text-text-subtle'}
                      />
                      <span className="min-w-0 flex-1">
                        {notice.text}
                        <time dateTime={notice.at} className="mt-0.5 block text-caption text-text-subtle">
                          {format.ago(notice.at)}
                        </time>
                      </span>
                      {fresh.has(notice.id) && (
                        <span className="mt-1.5 size-2 rounded-full bg-warn" title={t('Needs_New')} />
                      )}
                    </AppLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-small text-text-muted">{t('Notices_None')}</p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
