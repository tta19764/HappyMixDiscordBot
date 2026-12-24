import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { type ActiveRow, everyDay, type Order, orders, sorted } from '@/admin/active';
import type { ServerActivity } from '@/api/generated';
import { DayChart } from '../profile/DayChart';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { useColors } from '../theme';
import { Badge, Bar, Button, Card, Empty, Icon, Input, Loaded, Picture, Section, Segments, Txt } from '../ui';
import { Note } from './parts';

export const periods = { 7: 7, 30: 30, 90: 90, all: undefined } as const;
export const idleChoices = ['14', '30', '60', '90', '180'] as const;

type Tab = 'overview' | 'members' | 'channels';

/** Activity of everyone and every channel. */
export function Activity({
  query,
  days,
  tab,
  onTab,
}: {
  query: UseQueryResult<ServerActivity>;
  days: number;
  tab: string;
  onTab: (tab: Tab) => void;
}) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <Loaded query={query}>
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
          <View style={{ gap: 16, opacity: query.isPlaceholderData ? 0.5 : 1 }}>
            {!activity.complete && <Note tone="warn">{t('Act_NoList')}</Note>}
            {tab === 'members' ? (
              <Ranking key="members" rows={members} />
            ) : tab === 'channels' ? (
              <Ranking key="channels" rows={channels} />
            ) : (
              <Overview
                key={days}
                activity={activity}
                members={members}
                channels={channels}
                days={days}
                onTab={onTab}
              />
            )}
            <Txt size="small" tone="subtle">
              {activity.trackingSince ? t('Act_Since', format.date(activity.trackingSince)) : t('Act_NotStarted')}
            </Txt>
          </View>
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
  onTab,
}: {
  activity: ServerActivity;
  members: ActiveRow[];
  channels: ActiveRow[];
  days: number;
  onTab: (tab: Tab) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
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
  const top = (rows: ActiveRow[], title: TextKey, page: Tab, order: 'voice' | 'messages') => (
    <Section title={t(title)}>
      <Rows
        rows={sorted(
          rows.filter((row) => row[order] > 0),
          order,
        ).slice(0, 5)}
        order={order}
      />
      <Button onPress={() => onTab(page)}>{t('Act_SeeAll')}</Button>
    </Section>
  );
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {numbers.map(([label, value, hint]) => (
          <Card key={label} style={{ flexGrow: 1, flexBasis: '45%', padding: 12 }}>
            <Txt size="small" tone="subtle">
              {t(label)}
            </Txt>
            <Txt size="heading">{value}</Txt>
            {hint && (
              <Txt size="caption" tone="subtle">
                {hint}
              </Txt>
            )}
          </Card>
        ))}
      </View>
      <DayChart
        title={t('Act_VoiceTime')}
        days={all}
        value={(day) => day.voiceSeconds}
        split={{ of: (day) => day.mutedSeconds ?? 0, names: [t('Act_Unmuted'), t('Act_Muted')] }}
        show={format.seconds}
        units="time"
        color={colors.sky}
      />
      <DayChart
        title={t('Act_Messages')}
        days={all}
        value={(day) => day.messages}
        split={{ of: (day) => day.botMessages ?? 0, names: [t('Act_ByMembers'), t('Act_ByBots')] }}
        show={(value) => format.number(Math.round(value))}
        units="count"
        color={colors.violet}
      />
      {top(people, 'Act_TopMembers', 'members', 'voice')}
      {top(people, 'Act_TopWriters', 'members', 'messages')}
      {top(channels, 'Act_TopVoice', 'channels', 'voice')}
      {top(channels, 'Act_TopChannels', 'channels', 'messages')}
    </>
  );
}

/** Stands where a member's picture would. */
export function Place({ kind }: { kind: string | undefined }) {
  const colors = useColors();
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surface2,
      }}
    >
      {kind === 'voice' ? <Icon name="voice" color={colors.muted} /> : <Txt tone="muted">#</Txt>}
    </View>
  );
}

function Rows({ rows, order }: { rows: ActiveRow[]; order: Order }) {
  const t = useText();
  const { person, format } = useServer();
  const measure = order === 'messages' ? 'messages' : 'voice';
  const most = Math.max(1, ...rows.map((row) => row[measure]));
  if (rows.length === 0) return <Txt tone="muted">{t('Act_Nothing')}</Txt>;
  return rows.map((row) => (
    <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {row.kind ? (
        <Place kind={row.kind} />
      ) : (
        <Picture id={row.id} name={row.name} url={person(row.id).avatarUrl} size={36} />
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Txt bold lines={1} style={{ flexShrink: 1 }}>
            {row.name}
          </Txt>
          {row.bot && <Badge>{t('Act_Bot')}</Badge>}
        </View>
        <Bar value={row[measure] / most} />
        <Txt size="small" tone="subtle">
          {[
            row.voice > 0 && t('Act_InVoiceTime', format.seconds(row.voice)),
            row.muted > 0 && t('Rec_Muted', format.seconds(row.muted)),
            t('Rec_Messages', format.number(row.messages)),
            row.lastSeen ? t('Act_Seen', format.ago(row.lastSeen)) : t('Act_NeverSeen'),
            row.hint,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
      </View>
    </View>
  ));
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
      <Segments
        value={order}
        onChange={setOrder}
        options={orders.map((value) => ({ value, label: t(`Act_By_${value}`) }))}
      />
      <Input label={t('Act_Search')} value={search} onChangeText={setSearch} />
      {found.length === 0 ? (
        <Empty title={t('Act_NotFound')} />
      ) : (
        <Card style={{ gap: 16 }}>
          <Rows rows={found.slice(0, count)} order={order} />
        </Card>
      )}
      {found.length > count && <Button onPress={() => setCount(count + pageSize)}>{t('Act_More')}</Button>}
    </>
  );
}
