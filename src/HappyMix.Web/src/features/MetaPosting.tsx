import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  createMetaChannel,
  type DayOfWeek,
  type MetaPatch,
  type MetaPosts,
  type MetaPostsPage,
  type MetaRank,
  type MetaSchedule,
  type MetaSort,
  postMetaNow,
  saveMetaPosts,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { noon, weekdays } from '@/lib/format';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Choice, Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { metaPatches, metaRanks, metaSorts } from './DotaMeta';

const schedules: Record<MetaSchedule, [TextKey, TextKey]> = {
  off: ['Gf_PostOff', 'Gf_PostOffHelp'],
  daily: ['Meta_Schedule_Daily', 'Gf_PostDailyHelp'],
  everyTwoDays: ['Meta_Schedule_EveryTwoDays', 'Gf_PostTwoHelp'],
  weekly: ['Meta_Schedule_Weekly', 'Gf_PostWeeklyHelp'],
};
const refresh = [['meta-posts']];

/** Where and when the meta is posted in Discord. */
export function MetaPosting() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.metaPosts)} skeleton="h-120">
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
    refresh,
    send: () => saveMetaPosts({ path, body: posts, throwOnError: true }),
    done: 'Gf_PostSaved',
  });
  const create = useChange({
    refresh,
    send: () => createMetaChannel({ path, throwOnError: true }),
    done: 'Gf_PostChannelMade',
  });
  const post = useChange({ refresh, send: () => postMetaNow({ path, throwOnError: true }), done: 'Gf_PostedNow' });
  // Monday 4 January 2027 and the days after it.
  const dayName = (index: number) =>
    format.weekday(
      noon(`2027-01-0${4 + index}`)
        .toISOString()
        .slice(0, 10),
      'long',
    );
  const needsChannel = posts.schedule !== 'off' && !posts.channelId;
  const select = <Key extends string>(
    label: TextKey,
    value: Key,
    options: Record<Key, TextKey>,
    onChange: (value: Key) => void,
  ) => (
    <Field label={t(label)}>
      <select value={value} onChange={(event) => onChange(event.target.value as Key)} className={inputClass}>
        {(Object.keys(options) as Key[]).map((key) => (
          <option key={key} value={key}>
            {t(options[key])}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className="page-in grid items-start gap-5 xl:grid-cols-2">
      <Block title={t('Gf_PostWhen')}>
        <fieldset aria-label={t('Gf_PostWhen')} className="grid auto-rows-fr gap-2 sm:grid-cols-2">
          {(Object.keys(schedules) as MetaSchedule[]).map((key) => (
            <Choice key={key} aria-pressed={posts.schedule === key} onClick={() => set({ schedule: key })}>
              <span className="min-w-0">
                <span className="block font-medium">{t(schedules[key][0])}</span>
                <span className="block text-small text-text-muted">{t(schedules[key][1])}</span>
              </span>
            </Choice>
          ))}
        </fieldset>
        {posts.schedule !== 'off' && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {posts.schedule === 'weekly' && (
              <Field label={t('Meta_Day')}>
                <select
                  value={posts.day}
                  onChange={(event) => set({ day: event.target.value as DayOfWeek })}
                  className={inputClass}
                >
                  {weekdays.map((day, index) => (
                    <option key={day} value={day}>
                      {dayName(index)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t('Gf_PostHour')} hint={t('Gf_PostHourHelp')}>
              <select
                value={posts.hour}
                onChange={(event) => set({ hour: Number(event.target.value) })}
                className={inputClass}
              >
                {Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`).map((label, hour) => (
                  <option key={label} value={hour}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        <Field label={t('Meta_Channel')} className="mt-4">
          <select
            value={posts.channelId ?? ''}
            onChange={(event) => set({ channelId: event.target.value || null })}
            className={inputClass}
          >
            <option value="">{t('Meta_ChooseChannel')}</option>
            {page.channels.map((channel) => (
              <option key={channel.id} value={channel.id}>
                #{channel.name}
              </option>
            ))}
          </select>
        </Field>
        {needsChannel && <p className="mt-2 text-small text-danger">{t('Gf_PostNeedsChannel')}</p>}
        <Button
          className="mt-3 w-full"
          disabled={create.isPending || changed || page.channels.some(({ name }) => name === 'dota-meta')}
          onClick={() => create.mutate()}
        >
          <Icon name="plus" />
          {t('Meta_CreateChannel')}
        </Button>
      </Block>
      <Block title={t('Gf_PostWhat')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Gf_PostCount')}>
            <select
              value={posts.count}
              onChange={(event) => set({ count: Number(event.target.value) })}
              className={inputClass}
            >
              {page.counts.map((count) => (
                <option key={count} value={count}>
                  {t('Meta_TopN', count)}
                </option>
              ))}
            </select>
          </Field>
          {page.byRole && (
            <>
              {select<MetaRank>('Meta_RankLabel', posts.rank, metaRanks, (rank) => set({ rank }))}
              {select<MetaPatch>('Meta_PatchLabel', posts.patch, metaPatches, (patch) => set({ patch }))}
              {select<MetaSort>('Meta_SortLabel', posts.sort, metaSorts, (sort) => set({ sort }))}
              <Field label={t('Meta_MinPick')}>
                <select
                  value={posts.minPickRate}
                  onChange={(event) => set({ minPickRate: Number(event.target.value) })}
                  className={inputClass}
                >
                  {page.minPickRates.map((value) => (
                    <option key={value} value={value}>
                      {value === 0 ? t('Meta_MinPick_Any') : t('Meta_MinPick_N', format.number(value, 1))}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
        </div>
        <p className="mt-3 text-small text-text-muted">{t(page.byRole ? 'Meta_PostByRole' : 'Meta_PostByLane')}</p>
      </Block>
      <div className={cn('flex flex-wrap items-center gap-3 xl:col-span-2')}>
        <Button
          variant="primary"
          busy={save.isPending}
          disabled={!changed || needsChannel}
          onClick={() => save.mutate()}
        >
          {t('Plan_Save')}
        </Button>
        <Button disabled={changed || !page.posts.channelId || post.isPending} onClick={() => post.mutate()}>
          <Icon name="bell" />
          {t(post.isPending ? 'Gf_Posting' : 'Meta_PostNow')}
        </Button>
        {page.lastPostedAt && (
          <p className="text-small text-text-muted">{t('Gf_LastPosted', format.ago(page.lastPostedAt))}</p>
        )}
      </div>
    </div>
  );
}
