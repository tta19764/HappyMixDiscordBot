import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import {
  createMetaChannel,
  type MetaPosts,
  type MetaPostsPage,
  type MetaSchedule,
  postMetaNow,
  saveMetaPosts,
} from '@/api/generated';
import { metaPatches, metaRanks, metaSchedules, metaSorts } from '@/features/names';
import type { TextKey } from '@/lib/textKey';
import { useChange } from '../changes';
import { weekdays } from '../format';
import { Choice, Select } from '../pickers';
import { useServer, useText } from '../server';
import { Button, Loaded, Section, Txt } from '../ui';

const parts = [['meta-posts']];

/** Where and when the meta is posted in Discord. */
export function MetaPosting() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.metaPosts)}>
      {(page) => <Form key={JSON.stringify(page.posts)} page={page} />}
    </Loaded>
  );
}

function Form({ page }: { page: MetaPostsPage }) {
  const t = useText();
  const { server, format } = useServer();
  const [posts, setPosts] = useState(page.posts);
  const set = (change: Partial<MetaPosts>) => setPosts({ ...posts, ...change });
  const changed = JSON.stringify(posts) !== JSON.stringify(page.posts);
  const path = { guildId: server.id };
  const save = useChange({
    parts,
    send: () => saveMetaPosts({ path, body: posts, throwOnError: true }),
    done: () => t('Gf_PostSaved'),
  });
  const create = useChange({
    parts,
    send: () => createMetaChannel({ path, throwOnError: true }),
    done: () => t('Gf_PostChannelMade'),
  });
  const post = useChange({
    parts,
    send: () => postMetaNow({ path, throwOnError: true }),
    done: () => t('Gf_PostedNow'),
  });
  const needsChannel = posts.schedule !== 'off' && !posts.channelId;
  const choose = <Key extends string>(
    label: TextKey,
    value: Key,
    options: Record<Key, TextKey>,
    onChange: (value: Key) => void,
  ) => (
    <Field label={t(label)}>
      <Select
        label={t(label)}
        value={value}
        onChange={onChange}
        options={(Object.keys(options) as Key[]).map((key) => ({ value: key, label: t(options[key]) }))}
      />
    </Field>
  );
  return (
    <>
      <Section title={t('Gf_PostWhen')}>
        {(Object.keys(metaSchedules) as MetaSchedule[]).map((key) => (
          <Choice
            key={key}
            label={t(metaSchedules[key][0])}
            hint={t(metaSchedules[key][1])}
            selected={posts.schedule === key}
            onPress={() => set({ schedule: key })}
          />
        ))}
        {posts.schedule === 'weekly' && (
          <Field label={t('Meta_Day')}>
            <Select
              label={t('Meta_Day')}
              value={posts.day}
              onChange={(day) => set({ day })}
              options={weekdays.map((day) => ({ value: day, label: format.weekdayName(day) }))}
            />
          </Field>
        )}
        {posts.schedule !== 'off' && (
          <Field label={t('Gf_PostHour')} hint={t('Gf_PostHourHelp')}>
            <Select
              label={t('Gf_PostHour')}
              value={String(posts.hour)}
              onChange={(hour) => set({ hour: Number(hour) })}
              options={Array.from({ length: 24 }, (_, hour) => ({
                value: String(hour),
                label: `${String(hour).padStart(2, '0')}:00`,
              }))}
            />
          </Field>
        )}
        <Field label={t('Meta_Channel')}>
          <Select
            label={t('Meta_Channel')}
            value={posts.channelId ?? ''}
            onChange={(id) => set({ channelId: id || null })}
            options={[
              { value: '', label: t('Meta_ChooseChannel') },
              ...page.channels.map((channel) => ({ value: channel.id, label: `#${channel.name}` })),
            ]}
          />
        </Field>
        {needsChannel && <Txt tone="danger">{t('Gf_PostNeedsChannel')}</Txt>}
        <Button
          icon="plus"
          busy={create.isPending}
          disabled={changed || page.channels.some(({ name }) => name === 'dota-meta')}
          onPress={() => create.mutate()}
        >
          {t('Meta_CreateChannel')}
        </Button>
      </Section>
      <Section title={t('Gf_PostWhat')}>
        <Field label={t('Gf_PostCount')}>
          <Select
            label={t('Gf_PostCount')}
            value={String(posts.count)}
            onChange={(count) => set({ count: Number(count) })}
            options={page.counts.map((count) => ({ value: String(count), label: t('Meta_TopN', count) }))}
          />
        </Field>
        {page.byRole && (
          <>
            {choose('Meta_RankLabel', posts.rank, metaRanks, (rank) => set({ rank }))}
            {choose('Meta_PatchLabel', posts.patch, metaPatches, (patch) => set({ patch }))}
            {choose('Meta_SortLabel', posts.sort, metaSorts, (sort) => set({ sort }))}
            <Field label={t('Meta_MinPick')}>
              <Select
                label={t('Meta_MinPick')}
                value={String(posts.minPickRate)}
                onChange={(value) => set({ minPickRate: Number(value) })}
                options={page.minPickRates.map((value) => ({
                  value: String(value),
                  label: value === 0 ? t('Meta_MinPick_Any') : t('Meta_MinPick_N', format.number(value, 1)),
                }))}
              />
            </Field>
          </>
        )}
        <Txt size="small" tone="muted">
          {t(page.byRole ? 'Meta_PostByRole' : 'Meta_PostByLane')}
        </Txt>
      </Section>
      <Button kind="primary" busy={save.isPending} disabled={!changed || needsChannel} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
      <Button
        icon="bell"
        busy={post.isPending}
        disabled={changed || !page.posts.channelId}
        onPress={() => post.mutate()}
      >
        {t(post.isPending ? 'Gf_Posting' : 'Meta_PostNow')}
      </Button>
      {page.lastPostedAt && (
        <Txt size="small" tone="muted">
          {t('Gf_LastPosted', format.ago(page.lastPostedAt))}
        </Txt>
      )}
    </>
  );
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <View style={{ gap: 6 }}>
    <Txt size="small" bold>
      {label}
    </Txt>
    <View style={{ flexDirection: 'row' }}>{children}</View>
    {hint && (
      <Txt size="caption" tone="subtle">
        {hint}
      </Txt>
    )}
  </View>
);
