import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type EventChannelPosts,
  type EventNotifications,
  resetEventNotifications,
  saveEventNotifications,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { ChannelField, ReminderField } from '@/groups/ChannelField';
import { Toggle } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { Loaded, Segments, useChange } from './parts';

/** What HappyMix posts in Discord about this event, for whoever manages it. */
export function EventPosts({ eventId }: { eventId: string }) {
  const t = useText();
  const { queries } = useServer();
  const [open, setOpen] = useState(false);
  const query = useQuery({ ...queries.eventNotifications(eventId), enabled: open });
  return (
    <>
      <Button className="icon-host w-full" onClick={() => setOpen(true)}>
        <Icon name="bell" />
        {t('Ev_Posts')}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={t('Ev_Posts')} description={t('Ev_PostsLead')}>
        <Loaded query={query} skeleton="h-72">
          {(page) => <Choices eventId={eventId} page={page} />}
        </Loaded>
      </Sheet>
    </>
  );
}

interface Change {
  posts: EventChannelPosts;
  create?: boolean;
}

/** Every choice is saved at once. The first one gives the event its own settings. */
function Choices({ eventId, page }: { eventId: string; page: EventNotifications }) {
  const t = useText();
  const { server, queries } = useServer();
  const { state, channels } = page;
  const { posts } = state;
  const path = { guildId: server.id, eventId };
  const { queryKey } = queries.eventNotifications(eventId);
  const refresh = [['event-notifications', eventId]];
  const save = useChange<Change>({
    refresh,
    send: ({ posts, create }) => saveEventNotifications({ path, query: { create }, body: posts, throwOnError: true }),
    show: ({ posts, create }, set) =>
      !create &&
      set({ queryKey }, (now: EventNotifications) => ({ ...now, state: { ...now.state, own: true, posts } })),
  });
  const follow = useChange({
    refresh,
    inOrder: true,
    send: () => resetEventNotifications({ path, throwOnError: true }),
  });
  const set = (part: Partial<EventChannelPosts>, create = false) =>
    save.mutate({ posts: { ...posts, ...part }, create });
  const followed = state.hasGroup && !state.own;
  return (
    <div className="space-y-4">
      {state.hasGroup && (
        <Segments
          label={t('Ev_Posts')}
          value={state.own ? 'own' : 'group'}
          options={[
            { value: 'group', label: t('Ev_PostsGroup') },
            { value: 'own', label: t('Ev_PostsOwn') },
          ]}
          onChange={(value) => (value === 'own' ? set({}) : follow.mutate())}
        />
      )}
      {followed ? (
        <p className="rounded-card border border-border bg-sunken p-3 text-text-muted">
          {posts.enabled && state.channelName ? t('Ev_PostsFollow', state.channelName) : t('Ev_PostsFollowNone')}
        </p>
      ) : (
        <div className="page-in">
          <ChannelField value={posts} channels={channels} channelName={state.channelName} onChange={set} />
          <fieldset disabled={!posts.enabled} className="mt-4 divide-y divide-border border-t border-border">
            <legend className="sr-only">{t('Ev_Posts')}</legend>
            <ReminderField
              minutes={posts.reminderMinutes}
              usual={state.defaultReminderMinutes}
              disabled={!posts.enabled}
              onChange={(reminderMinutes) => set({ reminderMinutes })}
            />
            <Toggle
              label={t('Note_Updates')}
              hint={t('Note_UpdatesHint')}
              checked={posts.updates}
              disabled={!posts.enabled}
              onChange={(updates) => set({ updates })}
            />
          </fieldset>
        </div>
      )}
    </div>
  );
}
