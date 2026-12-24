import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { everyDay } from '@/admin/active';
import type { MyActivity } from '@/api/generated';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Bar, Card, Icon, Loaded, Section, Segments, Txt } from '../ui';
import { DayChart } from './DayChart';

const periods = { 7: 7, 30: 30, 90: 90, all: undefined } as const;
type Period = `${keyof typeof periods}`;

/** One's own time in voice and messages. Nobody else gets this. */
export function Activity() {
  const t = useText();
  const { queries } = useServer();
  const [period, setPeriod] = useState<Period>('30');
  const query = useQuery(queries.myActivity(periods[period]));
  return (
    <>
      <Txt size="heading">{t('Prof_Activity')}</Txt>
      <Segments
        value={period}
        onChange={setPeriod}
        options={(['7', '30', '90', 'all'] as const).map((value) => ({ value, label: t(`Act_Period_${value}`) }))}
      />
      <Loaded query={query}>
        {(activity) => <Numbers key={period} activity={activity} days={periods[period] ?? 90} />}
      </Loaded>
    </>
  );
}

function Numbers({ activity, days }: { activity: MyActivity; days: number }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const { voiceSeconds, mutedSeconds, messages, voicePlace, messagePlace, lastSeen, channels, trackingSince } =
    activity;
  const numbers = [
    [t('Act_VoiceTime'), format.seconds(voiceSeconds), voicePlace && t('Prof_Place', voicePlace)],
    [
      t('Act_Muted'),
      format.seconds(mutedSeconds),
      voiceSeconds > 0 && t('Prof_OfVoice', format.percent((mutedSeconds / voiceSeconds) * 100)),
    ],
    [t('Act_Messages'), format.number(messages), messagePlace && t('Prof_Place', messagePlace)],
    [t('Rec_LastSeen'), lastSeen ? format.ago(lastSeen) : '–', null],
  ] as const;
  const all = everyDay(activity.days, days);
  const weight = (channel: (typeof channels)[number]) => channel.voiceSeconds + channel.messages * 60;
  const most = Math.max(1, ...channels.map(weight));
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {numbers.map(([label, value, hint]) => (
          <Card key={label} style={{ flexGrow: 1, flexBasis: '45%', padding: 12 }}>
            <Txt size="small" tone="subtle">
              {label}
            </Txt>
            <Txt size="heading">{value}</Txt>
            {hint ? (
              <Txt size="caption" tone="subtle">
                {hint}
              </Txt>
            ) : null}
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
        show={(value) => format.number(Math.round(value))}
        units="count"
        color={colors.violet}
      />
      <Section title={t('Prof_Channels')}>
        {channels.length === 0 && <Txt tone="muted">{t('Act_Nothing')}</Txt>}
        {channels.map((channel) => (
          <View key={`${channel.voice}-${channel.name}`} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 18, alignItems: 'center' }}>
                {channel.voice ? <Icon name="voice" size={18} color={colors.subtle} /> : <Txt tone="subtle">#</Txt>}
              </View>
              <Txt lines={1} style={{ flex: 1 }}>
                {channel.name}
              </Txt>
              <Txt size="small" tone="muted">
                {[
                  channel.voiceSeconds > 0 && format.seconds(channel.voiceSeconds),
                  channel.messages > 0 && t('Rec_Messages', format.number(channel.messages)),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
            </View>
            <Bar value={weight(channel) / most} good />
          </View>
        ))}
      </Section>
      <Txt size="small" tone="subtle">
        {`${trackingSince ? t('Act_Since', format.date(trackingSince)) : t('Act_NotStarted')} ${t('Prof_OnlyYou')}`}
      </Txt>
    </>
  );
}
