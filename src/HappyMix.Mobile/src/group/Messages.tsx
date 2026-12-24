import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import {
  type GroupMessages,
  type GroupNotifications,
  type GroupPage,
  type GroupPosts,
  saveGroupMessages,
  saveGroupPosts,
  testGroupChannel,
} from '@/api/generated';
import { useGroupChange } from '../changes';
import { ChannelField, ReminderField } from '../posting';
import { useServer, useText } from '../server';
import { Button, Loaded, Section, Segments, Toggle, Txt } from '../ui';

/** The messages one gets about a group, and what is posted in its channel. */
export function Messages({ group }: { group: GroupPage }) {
  const t = useText();
  const { queries, person } = useServer();
  return (
    <Loaded query={useQuery(queries.groupNotifications(group.id))}>
      {(page) => (
        <>
          {page.mine && <Mine group={group} mine={page.mine} channel={page.channelName} />}
          {page.posts ? (
            <Posts group={group} page={page} posts={page.posts} />
          ) : (
            <Section title={t('Note_Posts')}>
              <Txt tone="muted">{page.channelName ? t('Note_PostsGo', page.channelName) : t('Note_NoPosts')}</Txt>
              <Txt size="small" tone="subtle">
                {t('Note_WhoChanges', person(group.organizerId).name)}
              </Txt>
            </Section>
          )}
        </>
      )}
    </Loaded>
  );
}

function Mine({ group, mine, channel }: { group: GroupPage; mine: GroupMessages; channel: string | null }) {
  const t = useText();
  const { server, queries } = useServer();
  const change = useGroupChange<GroupMessages>({
    parts: [['groups', group.id, 'notifications']],
    send: (body) => saveGroupMessages({ path: { guildId: server.id, groupId: group.id }, body, throwOnError: true }),
    show: (next, set) => set(queries.groupNotifications(group.id), (now) => ({ ...now, mine: next })),
  });
  const { choices } = mine;
  const choose = (part: GroupMessages['choices']) => change.mutate({ ...mine, choices: { ...choices, ...part } });
  const before = choices.reminderMinutes ?? 0;
  return (
    <Section title={t('Note_Mine')}>
      <Txt size="small" tone="muted">
        {t('Note_MineLead')}
      </Txt>
      <View style={{ gap: 8 }}>
        <Txt>{t('Note_Reminders')}</Txt>
        <Segments
          value={String(before)}
          onChange={(value) => choose({ reminderMinutes: Number(value) || null })}
          options={[...new Set([0, 15, 30, 60, before])]
            .sort((a, b) => a - b)
            .map((minutes) => ({
              value: String(minutes),
              label: minutes ? t('Note_Before', minutes) : t('Note_Off'),
            }))}
        />
      </View>
      <Toggle
        label={t('Note_Events')}
        hint={t('Note_EventsHint')}
        value={choices.events ?? true}
        onChange={(events) => choose({ events })}
      />
      <Toggle label={t('Note_Votes')} value={choices.votes ?? false} onChange={(votes) => choose({ votes })} />
      {group.canManage && (
        <Toggle
          label={t('Note_Requests')}
          hint={t('Note_RequestsHint')}
          value={choices.joinRequests ?? true}
          onChange={(joinRequests) => choose({ joinRequests })}
        />
      )}
      <Toggle
        label={t('Note_Playing')}
        hint={t('Note_PlayingHint')}
        value={mine.playing}
        onChange={(playing) => change.mutate({ ...mine, playing })}
      />
      {group.hasWatchlist && (
        <View style={{ gap: 8 }}>
          <Txt>{t('Note_Episodes')}</Txt>
          <Txt size="small" tone="subtle">
            {t('Note_EpisodesHint')}
          </Txt>
          <Segments
            value={mine.episodes}
            onChange={(episodes) => change.mutate({ ...mine, episodes })}
            options={[
              { value: 'groupChannel', label: channel ? `#${channel}` : t('Note_InChannel') },
              { value: 'dm', label: t('Note_Private') },
              { value: 'off', label: t('Note_Off') },
            ]}
          />
        </View>
      )}
    </Section>
  );
}

/** Every choice is saved at once, and shown before the server answers. */
function Posts({ group, page, posts }: { group: GroupPage; page: GroupNotifications; posts: GroupPosts }) {
  const t = useText();
  const { server, queries } = useServer();
  const path = { guildId: server.id, groupId: group.id };
  const change = useGroupChange<{ next: GroupPosts; create?: boolean }>({
    parts: [['groups', group.id, 'notifications']],
    send: ({ next, create }) => saveGroupPosts({ path, query: { create }, body: next, throwOnError: true }),
    show: ({ next, create }, set) =>
      !create && set(queries.groupNotifications(group.id), (now) => ({ ...now, posts: next })),
  });
  const test = useGroupChange({
    parts: [],
    send: () => testGroupChannel({ path, throwOnError: true }),
    done: () => t('Note_DoneTest'),
  });
  const { channel } = posts;
  const set = (part: Partial<GroupPosts['channel']>, create = false) =>
    change.mutate({ next: { ...posts, channel: { ...channel, ...part } }, create });
  const inChannel = [
    ['updates', 'Note_Updates', 'Note_UpdatesHint'],
    ['votes', 'Note_Votes', 'Note_PostVotesHint'],
    ...(group.hasWatchlist ? [['episodes', 'Note_Episodes', 'Note_PostEpisodesHint'] as const] : []),
  ] as const;
  const others = [
    ['playing', 'Note_Playing', 'Note_PostPlayingHint'],
    ['results', 'Note_Results', 'Note_ResultsHint'],
    ['weekly', 'Note_Weekly', 'Note_WeeklyHint'],
  ] as const;
  return (
    <Section title={t('Note_Posts')}>
      <ChannelField value={channel} channels={page.channels} channelName={page.channelName} onChange={set} />
      {channel.enabled && (
        <>
          <Button busy={change.isPending || test.isPending} onPress={() => test.mutate()}>
            {t('Note_Test')}
          </Button>
          <ReminderField
            minutes={channel.reminderMinutes}
            usual={page.defaultReminderMinutes}
            onChange={(reminderMinutes) => set({ reminderMinutes })}
          />
          {inChannel.map(([key, label, hint]) => (
            <Toggle
              key={key}
              label={t(label)}
              hint={t(hint)}
              value={channel[key]}
              onChange={(on) => set({ [key]: on })}
            />
          ))}
          {others.map(([key, label, hint]) => (
            <Toggle
              key={key}
              label={t(label)}
              hint={t(hint)}
              value={posts[key]}
              onChange={(on) => change.mutate({ next: { ...posts, [key]: on } })}
            />
          ))}
        </>
      )}
    </Section>
  );
}
