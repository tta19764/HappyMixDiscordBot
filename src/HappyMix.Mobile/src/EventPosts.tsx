import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type EventChannelPosts,
  type EventNotifications,
  resetEventNotifications,
  saveEventNotifications,
} from '@/api/generated';
import { useChange } from './changes';
import { ChannelField, ReminderField } from './posting';
import { useServer, useText } from './server';
import { Button, Loaded, Segments, Sheet, Toggle, Txt } from './ui';

/** What HappyMix posts in Discord about this event, for whoever manages it. */
export function EventPosts({ eventId }: { eventId: string }) {
  const t = useText();
  const { queries } = useServer();
  const [open, setOpen] = useState(false);
  const query = useQuery({ ...queries.eventNotifications(eventId), enabled: open });
  return (
    <>
      <Button icon="bell" onPress={() => setOpen(true)}>
        {t('Ev_Posts')}
      </Button>
      <Sheet open={open} close={() => setOpen(false)} title={t('Ev_Posts')}>
        <Txt size="small" tone="muted">
          {t('Ev_PostsLead')}
        </Txt>
        <Loaded query={query}>{(page) => <Choices eventId={eventId} page={page} />}</Loaded>
      </Sheet>
    </>
  );
}

/** Every choice is saved at once. The first one gives the event its own settings. */
function Choices({ eventId, page: { state, channels } }: { eventId: string; page: EventNotifications }) {
  const t = useText();
  const { server, queries } = useServer();
  const { posts } = state;
  const path = { guildId: server.id, eventId };
  const parts = [['event-notifications', eventId]];
  const save = useChange<{ posts: EventChannelPosts; create?: boolean }>({
    parts,
    send: ({ posts: body, create }) => saveEventNotifications({ path, query: { create }, body, throwOnError: true }),
    show: ({ posts: next, create }, set) =>
      !create &&
      set(queries.eventNotifications(eventId), (now) => ({ ...now, state: { ...now.state, own: true, posts: next } })),
  });
  const follow = useChange({ parts, send: () => resetEventNotifications({ path, throwOnError: true }) });
  const set = (part: Partial<EventChannelPosts>, create = false) =>
    save.mutate({ posts: { ...posts, ...part }, create });
  return (
    <>
      {state.hasGroup && (
        <Segments
          value={state.own ? 'own' : 'group'}
          options={[
            { value: 'group', label: t('Ev_PostsGroup') },
            { value: 'own', label: t('Ev_PostsOwn') },
          ]}
          onChange={(value) => (value === 'own' ? set({}) : follow.mutate())}
        />
      )}
      {state.hasGroup && !state.own ? (
        <Txt tone="muted">
          {posts.enabled && state.channelName ? t('Ev_PostsFollow', state.channelName) : t('Ev_PostsFollowNone')}
        </Txt>
      ) : (
        <>
          <ChannelField value={posts} channels={channels} channelName={state.channelName} onChange={set} />
          {posts.enabled && (
            <>
              <ReminderField
                minutes={posts.reminderMinutes}
                usual={state.defaultReminderMinutes}
                onChange={(reminderMinutes) => set({ reminderMinutes })}
              />
              <Toggle
                label={t('Note_Updates')}
                hint={t('Note_UpdatesHint')}
                value={posts.updates}
                onChange={(updates) => set({ updates })}
              />
            </>
          )}
        </>
      )}
    </>
  );
}
