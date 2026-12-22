import { useQuery } from '@tanstack/react-query';
import {
  type EpisodeDeliveryMode,
  type GroupPage as Group,
  type GroupMessages,
  type GroupNotifications,
  type GroupPosts,
  saveGroupMessages,
  saveGroupPosts,
  testGroupChannel,
} from '@/api/generated';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Field, inputClass, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Block, Toggle, useGroupChange } from './parts';

export function NotificationsTab({ group }: { group: Group }) {
  const t = useText();
  const { queries, person } = useServer();
  return (
    <Loaded query={useQuery(queries.groupNotifications(group.id))} skeleton="h-96">
      {(page) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {page.mine && <Messages group={group} page={page} mine={page.mine} />}
          {page.posts ? (
            <Posts group={group} page={page} posts={page.posts} />
          ) : (
            <Card className="p-4 text-text-muted md:p-5">
              <p>{page.channelName ? t('Note_PostsGo', page.channelName) : t('Note_NoPosts')}</p>
              <p>{t('Note_WhoChanges', person(group.organizerId).name)}</p>
            </Card>
          )}
        </div>
      )}
    </Loaded>
  );
}

const reminders = [15, 30, 60];

/** Every choice is saved at once, and shown before the server answers. */
function Messages({ group, page, mine }: { group: Group; page: GroupNotifications; mine: GroupMessages }) {
  const t = useText();
  const { server, queries } = useServer();
  const { queryKey } = queries.groupNotifications(group.id);
  const change = useGroupChange<GroupMessages>({
    refresh: [['groups', group.id, 'notifications']],
    send: (body) => saveGroupMessages({ path: { guildId: server.id, groupId: group.id }, body, throwOnError: true }),
    show: (next, set) => set({ queryKey }, (now: GroupNotifications) => ({ ...now, mine: next })),
  });
  const { choices } = mine;
  const choose = (part: GroupMessages['choices']) => change.mutate({ ...mine, choices: { ...choices, ...part } });
  return (
    <Block title={t('Note_Mine')}>
      <p className="-mt-1 mb-3 text-small text-text-subtle">{t('Note_MineLead')}</p>
      <div className="divide-y divide-border">
        <Choose
          label={t('Note_Reminders')}
          hint={t('Note_RemindersHint')}
          value={String(choices.reminderMinutes ?? 0)}
          onChange={(value) => choose({ reminderMinutes: Number(value) || null })}
          options={[
            ['0', t('Note_Off')],
            ...withOwn(choices.reminderMinutes).map((minutes): Option => [String(minutes), t('Note_Before', minutes)]),
          ]}
        />
        <Toggle
          label={t('Note_Events')}
          hint={t('Note_EventsHint')}
          checked={choices.events ?? true}
          onChange={(events) => choose({ events })}
        />
        <Toggle
          label={t('Note_Votes')}
          hint={t('Note_VotesHint')}
          checked={choices.votes ?? false}
          onChange={(votes) => choose({ votes })}
        />
        {group.canManage && (
          <Toggle
            label={t('Note_Requests')}
            hint={t('Note_RequestsHint')}
            checked={choices.joinRequests ?? true}
            onChange={(joinRequests) => choose({ joinRequests })}
          />
        )}
        <Toggle
          label={t('Note_Playing')}
          hint={t('Note_PlayingHint')}
          checked={mine.playing}
          onChange={(playing) => change.mutate({ ...mine, playing })}
        />
        {group.hasWatchlist && (
          <Choose
            label={t('Note_Episodes')}
            hint={t('Note_EpisodesHint')}
            value={mine.episodes}
            onChange={(episodes) => change.mutate({ ...mine, episodes: episodes as EpisodeDeliveryMode })}
            options={[
              ['groupChannel', page.channelName ? `#${page.channelName}` : t('Note_InChannel')],
              ['dm', t('Note_Private')],
              ['off', t('Note_Off')],
            ]}
          />
        )}
      </div>
    </Block>
  );
}

function Posts({ group, page, posts }: { group: Group; page: GroupNotifications; posts: GroupPosts }) {
  const t = useText();
  const { server, queries } = useServer();
  const { queryKey } = queries.groupNotifications(group.id);
  const path = { guildId: server.id, groupId: group.id };
  const change = useGroupChange<GroupPosts>({
    refresh: [['groups', group.id, 'notifications']],
    send: (body) => saveGroupPosts({ path, body, throwOnError: true }),
    show: (next, set) => set({ queryKey }, (now: GroupNotifications) => ({ ...now, posts: next })),
  });
  const test = useGroupChange({
    refresh: [],
    send: () => testGroupChannel({ path, throwOnError: true }),
    done: 'Note_DoneTest',
  });
  const { channel } = posts;
  const set = (part: Partial<GroupPosts['channel']>) => change.mutate({ ...posts, channel: { ...channel, ...part } });
  const known = page.channels.some((item) => item.id === channel.channelId);
  return (
    <Block title={t('Note_Posts')}>
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <Field label={t('Note_Channel')} hint={t('Note_ChannelHint')}>
          <select
            value={channel.enabled ? (channel.channelId ?? '') : ''}
            onChange={(event) =>
              set(event.target.value ? { enabled: true, channelId: event.target.value } : { enabled: false })
            }
            className={inputClass}
          >
            <option value="">{t('Note_DontPost')}</option>
            {channel.enabled && channel.channelId && !known && (
              <option value={channel.channelId}>
                {page.channelName ? `#${page.channelName}` : t('Note_LostChannel')}
              </option>
            )}
            {page.channels.map((item) => (
              <option key={item.id} value={item.id}>
                #{item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Note_Language')}>
          <select
            value={channel.language}
            disabled={!channel.enabled}
            onChange={(event) => set({ language: event.target.value })}
            className={inputClass}
          >
            <option value="en">English</option>
            <option value="uk">Українська</option>
            <option value="ru">Русский</option>
          </select>
        </Field>
      </div>
      <Button
        className="mt-3"
        disabled={!channel.enabled || change.isPending || test.isPending}
        onClick={() => test.mutate()}
      >
        {t('Note_Test')}
      </Button>
      <fieldset disabled={!channel.enabled} className="mt-4 divide-y divide-border border-t border-border">
        <legend className="sr-only">{t('Note_Posts')}</legend>
        <Choose
          label={t('Note_Reminders')}
          hint={t('Note_PostRemindersHint')}
          value={channel.reminderMinutes === null ? '' : String(channel.reminderMinutes)}
          disabled={!channel.enabled}
          onChange={(value) => set({ reminderMinutes: value === '' ? null : Number(value) })}
          options={[
            ['', t('Note_Default', page.defaultReminderMinutes)],
            ...withOwn(channel.reminderMinutes).map((minutes): Option => [String(minutes), t('Note_Before', minutes)]),
            ['0', t('Note_Off')],
          ]}
        />
        {(
          [
            ['updates', 'Note_Updates', 'Note_UpdatesHint'],
            ['votes', 'Note_Votes', 'Note_PostVotesHint'],
            ...(group.hasWatchlist ? [['episodes', 'Note_Episodes', 'Note_PostEpisodesHint'] as const] : []),
          ] as const satisfies readonly (readonly ['updates' | 'votes' | 'episodes', TextKey, TextKey])[]
        ).map(([key, label, hint]) => (
          <Toggle
            key={key}
            label={t(label)}
            hint={t(hint)}
            checked={channel[key]}
            disabled={!channel.enabled}
            onChange={(on) => set({ [key]: on })}
          />
        ))}
        {(
          [
            ['playing', 'Note_Playing', 'Note_PostPlayingHint'],
            ['results', 'Note_Results', 'Note_ResultsHint'],
            ['weekly', 'Note_Weekly', 'Note_WeeklyHint'],
          ] as const
        ).map(([key, label, hint]) => (
          <Toggle
            key={key}
            label={t(label)}
            hint={t(hint)}
            checked={posts[key]}
            disabled={!channel.enabled}
            onChange={(on) => change.mutate({ ...posts, [key]: on })}
          />
        ))}
      </fieldset>
    </Block>
  );
}

type Option = [value: string, label: string];

/** The usual times, with the saved one when it is something else. */
const withOwn = (minutes: number | null | undefined) =>
  [...new Set([...reminders, ...(minutes ? [minutes] : [])])].toSorted((a, b) => a - b);

function Choose({
  label,
  hint,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  options: Option[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className={cn('flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 py-2', disabled && 'opacity-45')}>
      <span className="min-w-0 flex-1 basis-48">
        <span className="block font-medium">{label}</span>
        <span className="block text-small text-text-subtle">{hint}</span>
      </span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={cn(inputClass, 'w-auto max-w-full')}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
