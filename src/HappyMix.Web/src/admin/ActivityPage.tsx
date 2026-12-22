import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import {
  type ActivityDay,
  type CleanupResult,
  deleteIdleChannels,
  type IdleList,
  removeIdleMembers,
  type ServerActivity,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Badge, Bar, Button, Card } from '@/components/ui';
import { Block, Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { type ActiveRow, everyDay, type Order, orders, scale, sorted } from './active';
import { Note, PageHead, Tabs } from './parts';

const periods = { 7: 7, 30: 30, 90: 90, all: undefined } as const;
type Period = `${keyof typeof periods}`;
const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Act_Overview'],
  ['members', 'Act_Members'],
  ['channels', 'Act_Channels'],
  ['cleanup', 'Act_Cleanup'],
];

/** Who and which channels are active, and removing those that aren't. */
export function ActivityPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const [period, setPeriod] = useState<Period>('30');
  const [key] = tabs.find(([item]) => item === tab) ?? [undefined];
  return (
    <>
      <PageHead title={t('Activity_Title')} lead={t('Act_Lead')} />
      <Tabs
        label={t('Activity_Title')}
        page="activity"
        open={key}
        items={tabs.map(([item, label]) => ({ key: item, label: t(label) }))}
      />
      {key === 'cleanup' ? (
        <Cleanup />
      ) : (
        <>
          <Segments
            label={t('Act_Period')}
            value={period}
            options={(['7', '30', '90', 'all'] as const).map((value) => ({ value, label: t(`Act_Period_${value}`) }))}
            onChange={setPeriod}
            className="mb-4"
          />
          <Numbers period={period} tab={key} />
        </>
      )}
    </>
  );
}

function Numbers({ period, tab }: { period: Period; tab: string | undefined }) {
  const t = useText();
  const { queries, person, format } = useServer();
  const query = useQuery(queries.activity(periods[period]));
  return (
    <Loaded query={query} skeleton="h-120">
      {(activity) => {
        const members = activity.members.map(
          (member): ActiveRow => ({
            id: member.userId,
            name: person(member.userId).name,
            bot: member.isBot,
            voice: member.voiceSeconds,
            muted: member.mutedSeconds,
            messages: member.messages,
            lastSeen: member.lastSeen,
            since: member.joinedAt,
          }),
        );
        const channels = activity.channels.map(
          (channel): ActiveRow => ({
            id: channel.id,
            name: channel.name,
            kind: channel.kind,
            hint: channel.category ?? undefined,
            voice: channel.voiceSeconds,
            muted: 0,
            messages: channel.messages,
            lastSeen: channel.lastSeen,
            since: channel.createdAt,
          }),
        );
        return (
          <div className={cn('space-y-4 transition-opacity duration-120', query.isPlaceholderData && 'opacity-50')}>
            {!activity.complete && <Note tone="warn">{t('Act_NoList')}</Note>}
            {tab === 'members' ? (
              <Ranking key="members" rows={members} />
            ) : tab === 'channels' ? (
              <Ranking key="channels" rows={channels} />
            ) : (
              <Overview activity={activity} members={members} channels={channels} days={periods[period] ?? 90} />
            )}
            <p className="text-small text-text-subtle">
              {activity.trackingSince ? t('Act_Since', format.date(activity.trackingSince)) : t('Act_NotStarted')}
            </p>
          </div>
        );
      }}
    </Loaded>
  );
}

function Overview({
  activity,
  members,
  channels,
  days,
}: {
  activity: ServerActivity;
  members: ActiveRow[];
  channels: ActiveRow[];
  days: number;
}) {
  const t = useText();
  const { server, format } = useServer();
  const people = members.filter((member) => !member.bot);
  const active = (rows: ActiveRow[]) => rows.filter((row) => row.voice + row.messages > 0);
  const sum = (part: 'voice' | 'muted' | 'messages') => members.reduce((total, member) => total + member[part], 0);
  const voice = sum('voice');
  const numbers: [TextKey, string, string?][] = [
    ['Act_ActiveMembers', t('Act_Of', active(people).length, people.length)],
    ['Act_ActiveChannels', t('Act_Of', active(channels).length, channels.length)],
    [
      'Act_VoiceTime',
      format.seconds(voice),
      voice > 0 ? t('Act_MutedShare', format.percent((sum('muted') / voice) * 100)) : undefined,
    ],
    ['Act_Messages', format.number(sum('messages'))],
  ];
  const all = everyDay(activity.days, days);
  const top = (rows: ActiveRow[], title: TextKey, page: string, order: 'voice' | 'messages') => (
    <Block
      title={t(title)}
      aside={
        <AppLink
          href={`/app/servers/${server.id}/activity/${page}`}
          className="text-small text-text-muted underline underline-offset-3 hover:text-text"
        >
          {t('Act_SeeAll')}
        </AppLink>
      }
    >
      <Rows
        rows={sorted(
          rows.filter((row) => row[order] > 0),
          order,
        ).slice(0, 5)}
        order={order}
      />
    </Block>
  );
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {numbers.map(([label, value, hint]) => (
          <Card key={label} className="p-4">
            <dt className="text-small text-text-subtle">{t(label)}</dt>
            <dd className="text-heading font-semibold tabular-nums">{value}</dd>
            {hint && <dd className="text-small text-text-subtle">{hint}</dd>}
          </Card>
        ))}
      </dl>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Chart
          title={t('Act_VoiceTime')}
          days={all}
          value={(day) => day.voiceSeconds}
          part={(day) => day.mutedSeconds ?? 0}
          show={format.seconds}
          names={[t('Act_Unmuted'), t('Act_Muted')]}
          units="time"
          color="bg-c-sky"
        />
        <Chart
          title={t('Act_Messages')}
          days={all}
          value={(day) => day.messages}
          part={(day) => day.botMessages ?? 0}
          show={(value) => format.number(Math.round(value))}
          names={[t('Act_ByMembers'), t('Act_ByBots')]}
          units="count"
          color="bg-c-violet"
        />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {top(people, 'Act_TopMembers', 'members', 'voice')}
        {top(people, 'Act_TopWriters', 'members', 'messages')}
        {top(channels, 'Act_TopVoice', 'channels', 'voice')}
        {top(channels, 'Act_TopChannels', 'channels', 'messages')}
      </div>
    </>
  );
}

/** A bar for each day; the part on top (muted time, bots) is grey. The line above says what the chosen day had. */
function Chart({
  title,
  days,
  value,
  part,
  show,
  names,
  units,
  color,
}: {
  title: string;
  days: ActivityDay[];
  value: (day: ActivityDay) => number;
  part: (day: ActivityDay) => number;
  show: (value: number) => string;
  names: [string, string];
  units: 'time' | 'count';
  color: string;
}) {
  const t = useText();
  const { format } = useServer();
  const [chosen, setChosen] = useState<number>();
  const { step, lines } = scale(Math.max(0, ...days.map(value)), units);
  const top = step * lines;
  const marks = Array.from({ length: lines + 1 }, (_, line) => line * step);
  // About six dates under the bars, each with a line up through the chart.
  const every = Math.ceil(days.length / 6);
  const dated = (index: number) => (days.length - 1 - index) % every === 0;
  const total = days.reduce((sum, day) => sum + value(day), 0);
  const day = chosen === undefined ? undefined : days[chosen];
  const date = (item: ActivityDay | undefined) => (item ? format.shortDate(noon(item.day)) : '');
  return (
    <Block title={title}>
      <p className="-mt-2 mb-3 min-h-10 text-small text-text-muted" aria-live="polite">
        {day
          ? `${date(day)}: ${show(value(day))}${part(day) > 0 ? ` (${names[1].toLowerCase()}: ${show(part(day))})` : ''} · ${t('Act_People', day.people)}`
          : t('Act_Total', show(total), show(total / days.length))}
      </p>
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="flex h-44 flex-col-reverse justify-between text-right text-caption text-text-subtle tabular-nums"
        >
          {marks.map((mark) => (
            <span key={mark} className="flex h-0 items-center justify-end whitespace-nowrap">
              {mark === 0 ? '0' : show(mark)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col-reverse justify-between">
              {marks.map((mark) => (
                <span key={mark} className={cn('-mb-px h-px', mark === 0 ? 'bg-border-strong' : 'bg-border')} />
              ))}
            </div>
            <div aria-hidden="true" className="absolute inset-0 flex">
              {days.map((item, index) => (
                <span key={item.day} className="flex flex-1 justify-center">
                  {dated(index) && <span className="w-px bg-border" />}
                </span>
              ))}
            </div>
            <fieldset
              aria-label={title}
              className="absolute inset-0 flex items-end"
              onMouseLeave={() => setChosen(undefined)}
            >
              {days.map((item, index) => {
                const all = value(item);
                return (
                  <button
                    key={item.day}
                    type="button"
                    tabIndex={index === days.length - 1 ? 0 : -1}
                    aria-label={`${date(item)}: ${show(all)}`}
                    onMouseEnter={() => setChosen(index)}
                    onFocus={() => setChosen(index)}
                    onBlur={() => setChosen(undefined)}
                    onClick={() => setChosen(index)}
                    onKeyDown={(event) => {
                      const next =
                        event.key === 'ArrowLeft'
                          ? event.currentTarget.previousElementSibling
                          : event.key === 'ArrowRight'
                            ? event.currentTarget.nextElementSibling
                            : null;
                      (next as HTMLElement | null)?.focus();
                    }}
                    className={cn(
                      'group flex h-full min-w-0 flex-1 flex-col justify-end px-px transition-opacity duration-120',
                      chosen !== undefined && chosen !== index && 'opacity-50',
                    )}
                  >
                    {all > 0 && (
                      <span
                        className="flex min-h-0.5 w-full flex-col overflow-hidden rounded-t-[2px]"
                        style={{ height: `${(all / top) * 100}%` }}
                      >
                        <span className="bg-border-strong" style={{ height: `${(part(item) / all) * 100}%` }} />
                        <span className={cn('flex-1', color)} />
                      </span>
                    )}
                  </button>
                );
              })}
            </fieldset>
          </div>
          <div aria-hidden="true" className="flex text-caption text-text-subtle">
            {days.map((item, index) => (
              <span key={item.day} className="h-5 min-w-0 flex-1">
                {dated(index) && (
                  <span
                    className={cn(
                      'flex pt-1 whitespace-nowrap',
                      index === days.length - 1 ? 'justify-end' : 'justify-center',
                    )}
                  >
                    {/* Every other one on a phone, so they don’t run into each other. */}
                    <span className={cn(((days.length - 1 - index) / every) % 2 === 1 && 'max-sm:hidden')}>
                      {format.dayShortMonth(noon(item.day))}
                    </span>
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
      <ul className="mt-2 flex flex-wrap gap-4 text-small text-text-muted">
        {[color, 'bg-border-strong'].map((swatch, index) => (
          <li key={swatch} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn('size-2.5 rounded-[2px]', swatch)} />
            {names[index]}
          </li>
        ))}
      </ul>
    </Block>
  );
}

const Place = ({ kind }: { kind: string | undefined }) => (
  <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface-2 text-text-muted">
    {kind === 'voice' ? <Icon name="voice" /> : <span aria-hidden="true">#</span>}
  </span>
);

function Rows({ rows, order }: { rows: ActiveRow[]; order: Order }) {
  const t = useText();
  const { person, format } = useServer();
  const measure = order === 'messages' ? 'messages' : 'voice';
  const most = Math.max(1, ...rows.map((row) => row[measure]));
  if (rows.length === 0) return <p className="text-text-muted">{t('Act_Nothing')}</p>;
  return (
    <ul className="divide-y divide-border">
      {rows.map((row) => (
        <li key={row.id} className="flex items-center gap-3 py-2.5">
          {row.kind ? <Place kind={row.kind} /> : <Avatar id={row.id} name={row.name} url={person(row.id).avatarUrl} />}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex items-center gap-2">
              <span className="truncate font-medium">{row.name}</span>
              {row.bot && <Badge>{t('Act_Bot')}</Badge>}
            </p>
            <Bar value={row[measure] / most} tone="info" />
            <p className="text-small text-text-subtle">
              {[
                row.voice > 0 && t('Act_InVoiceTime', format.seconds(row.voice)),
                row.muted > 0 && t('Rec_Muted', format.seconds(row.muted)),
                t('Rec_Messages', format.number(row.messages)),
                row.lastSeen ? t('Act_Seen', format.ago(row.lastSeen)) : t('Act_NeverSeen'),
                row.hint,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const pageSize = 50;

function Ranking({ rows }: { rows: ActiveRow[] }) {
  const t = useText();
  const [order, setOrder] = useState<Order>(rows[0]?.kind ? 'messages' : 'voice');
  const [search, setSearch] = useState('');
  const [count, setCount] = useState(pageSize);
  const found = sorted(
    rows.filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase())),
    order,
  );
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Segments
          label={t('Act_Order')}
          value={order}
          options={orders.map((value) => ({ value, label: t(`Act_By_${value}`) }))}
          onChange={setOrder}
        />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={t('Act_Search')}
          placeholder={t('Act_Search')}
          className={cn(inputClass, 'w-auto min-w-48 flex-1')}
        />
      </div>
      {found.length === 0 ? (
        <Empty title={t('Act_NotFound')} />
      ) : (
        <Card className="px-4 py-1.5">
          <Rows rows={found.slice(0, count)} order={order} />
        </Card>
      )}
      {found.length > count && (
        <Button onClick={() => setCount(count + pageSize)} className="w-full">
          {t('Act_More')}
        </Button>
      )}
    </>
  );
}

const idleChoices = ['14', '30', '60', '90', '180'] as const;

function Cleanup() {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const [days, setDays] = useState<(typeof idleChoices)[number]>('30');
  const query = useQuery(queries.idle(Number(days)));
  const path = { guildId: server.id };
  const seen = (at: string | null, since: string | null, word: TextKey) =>
    [at ? t('Act_Seen', format.ago(at)) : t('Act_NeverSeen'), since && t(word, format.date(since))]
      .filter(Boolean)
      .join(' · ');
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 font-medium">{t('Act_IdleFor')}</p>
        <Segments
          label={t('Act_IdleFor')}
          value={days}
          options={idleChoices.map((value) => ({ value, label: format.amount(Number(value) * 1440) }))}
          onChange={setDays}
        />
      </div>
      <Loaded query={query}>
        {(idle: IdleList) => (
          <>
            {idle.tooShort && <Note tone="warn">{t('Act_TooShort', format.amount(Number(days) * 1440))}</Note>}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
              <Picker
                key={`members-${days}`}
                title={t('Act_IdleMembers')}
                lead={t('Act_IdleMembersHint')}
                items={idle.members.map((member) => ({
                  id: member.userId,
                  name: person(member.userId).name,
                  hint: seen(member.lastSeen, member.joinedAt, 'Act_JoinedAt'),
                  picture: (
                    <Avatar
                      id={member.userId}
                      name={person(member.userId).name}
                      url={person(member.userId).avatarUrl}
                    />
                  ),
                }))}
                action={(count) => t.count('Act_RemoveMembers', count)}
                warning={t('Act_RemoveMembersBody')}
                done="Act_MembersRemoved"
                send={async (ids) =>
                  (await removeIdleMembers({ path, body: { ids, idleDays: Number(days) }, throwOnError: true })).data
                }
              />
              <Picker
                key={`channels-${days}`}
                title={t('Act_IdleChannels')}
                lead={t('Act_IdleChannelsHint')}
                items={idle.channels.map((channel) => ({
                  id: channel.id,
                  name: channel.name,
                  hint: [channel.category, seen(channel.lastSeen, channel.createdAt, 'Act_CreatedAt')]
                    .filter(Boolean)
                    .join(' · '),
                  picture: <Place kind={channel.kind} />,
                }))}
                action={(count) => t.count('Act_DeleteChannels', count)}
                warning={t('Act_DeleteChannelsBody')}
                done="Act_ChannelsDeleted"
                send={async (ids) =>
                  (await deleteIdleChannels({ path, body: { ids, idleDays: Number(days) }, throwOnError: true })).data
                }
              />
            </div>
          </>
        )}
      </Loaded>
    </div>
  );
}

const most = 100;

function Picker({
  title,
  lead,
  items,
  action,
  warning,
  done,
  send,
}: {
  title: string;
  lead: string;
  items: { id: string; name: string; hint: string; picture: ReactNode }[];
  action: (count: number) => string;
  warning: string;
  done: TextKey;
  send: (ids: string[]) => Promise<CleanupResult>;
}) {
  const t = useText();
  const [chosen, setChosen] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<CleanupResult>();
  // Someone may have come back since they were chosen.
  const ids = chosen.filter((id) => items.some((item) => item.id === id));
  const clean = useChange<string[]>({
    send: async (input) => setResult(await send(input)),
    after: () => setChosen([]),
    refresh: [['activity'], ['people'], ['membership']],
  });
  const all = items.slice(0, most).map((item) => item.id);
  return (
    <Block title={title} aside={<Badge>{items.length}</Badge>}>
      <p className="-mt-2 mb-3 text-small text-text-subtle">{lead}</p>
      {result && (
        <p role="status" className="mb-3 rounded-card bg-mint-tint p-3 text-small text-mint">
          {t.count(done, result.removed)} {result.skipped > 0 && t('Act_Skipped', result.skipped)}
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-text-muted">{t('Act_NobodyIdle')}</p>
      ) : (
        <>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border font-medium">
            <input
              type="checkbox"
              checked={ids.length === all.length}
              onChange={(event) => setChosen(event.target.checked ? all : [])}
              className="size-4.5 accent-brand"
            />
            {items.length > most ? t('Act_ChooseFirst', most) : t('Act_ChooseAll')}
          </label>
          <ul className="max-h-120 divide-y divide-border overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2 hover:bg-hover">
                  <input
                    type="checkbox"
                    checked={ids.includes(item.id)}
                    disabled={!ids.includes(item.id) && ids.length >= most}
                    onChange={(event) =>
                      setChosen(event.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))
                    }
                    className="size-4.5 shrink-0 accent-brand"
                  />
                  {item.picture}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.name}</span>
                    <span className="block text-small text-text-subtle">{item.hint}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <Button
            onClick={() => setAsking(true)}
            disabled={ids.length === 0 || clean.isPending}
            className="mt-3 w-full border-danger-line bg-danger-tint text-danger hover:border-danger"
          >
            {ids.length === 0 ? t('Act_NoneChosen') : action(ids.length)}
          </Button>
        </>
      )}
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={`${action(ids.length)}?`}
        action={action(ids.length)}
        onConfirm={() => {
          setAsking(false);
          clean.mutate(ids);
        }}
      >
        <p>{warning}</p>
        <ul className="list-disc pl-5">
          {items
            .filter((item) => ids.includes(item.id))
            .map((item) => (
              <li key={item.id}>{item.name}</li>
            ))}
        </ul>
      </Confirm>
    </Block>
  );
}
