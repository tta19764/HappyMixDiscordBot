import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { everyDay } from '@/admin/active';
import { DayChart } from '@/admin/DayChart';
import type { MyActivity as Activity } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Bar, Card } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const periods = { 7: 7, 30: 30, 90: 90, all: undefined } as const;
type Period = `${keyof typeof periods}`;

/** One's own time in voice and messages. Nobody else gets this page. */
export function MyActivity() {
  const t = useText();
  const { queries } = useServer();
  const [period, setPeriod] = useState<Period>('30');
  const query = useQuery(queries.myActivity(periods[period]));
  return (
    <section aria-label={t('Prof_Activity')} className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="flex-1 basis-40 text-heading font-semibold">{t('Prof_Activity')}</h2>
        <Segments
          label={t('Act_Period')}
          value={period}
          options={(['7', '30', '90', 'all'] as const).map((value) => ({ value, label: t(`Act_Period_${value}`) }))}
          onChange={setPeriod}
        />
      </div>
      <Loaded query={query} skeleton="h-120">
        {(activity) => (
          <div className={cn('space-y-4 transition-opacity duration-120', query.isPlaceholderData && 'opacity-50')}>
            <Numbers activity={activity} days={periods[period] ?? 90} />
          </div>
        )}
      </Loaded>
    </section>
  );
}

function Numbers({ activity, days }: { activity: Activity; days: number }) {
  const t = useText();
  const { format } = useServer();
  const { voiceSeconds, mutedSeconds, messages, voicePlace, messagePlace, lastSeen, channels, trackingSince } =
    activity;
  const numbers: [TextKey, string, string | false | 0 | null][] = [
    ['Act_VoiceTime', format.seconds(voiceSeconds), voicePlace && t('Prof_Place', voicePlace)],
    [
      'Act_Muted',
      format.seconds(mutedSeconds),
      voiceSeconds > 0 && t('Prof_OfVoice', format.percent((mutedSeconds / voiceSeconds) * 100)),
    ],
    ['Act_Messages', format.number(messages), messagePlace && t('Prof_Place', messagePlace)],
    ['Rec_LastSeen', lastSeen ? format.ago(lastSeen) : '–', null],
  ];
  const all = everyDay(activity.days, days);
  const weight = (channel: (typeof channels)[number]) => channel.voiceSeconds + channel.messages * 60;
  const most = Math.max(1, ...channels.map(weight));
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {numbers.map(([label, value, hint]) => (
          <Card key={label} className="p-4">
            <dt className="text-small text-text-subtle">{t(label)}</dt>
            <dd className="text-heading font-semibold tabular-nums">{value}</dd>
            {hint && <dd className="text-small text-text-subtle">{hint}</dd>}
          </Card>
        ))}
      </dl>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <DayChart
          title={t('Act_VoiceTime')}
          days={all}
          value={(day) => day.voiceSeconds}
          split={{ of: (day) => day.mutedSeconds ?? 0, names: [t('Act_Unmuted'), t('Act_Muted')] }}
          show={format.seconds}
          units="time"
          color="bg-c-sky"
        />
        <DayChart
          title={t('Act_Messages')}
          days={all}
          value={(day) => day.messages}
          show={(value) => format.number(Math.round(value))}
          units="count"
          color="bg-c-violet"
        />
      </div>
      <Block title={t('Prof_Channels')}>
        {channels.length === 0 ? (
          <p className="text-text-muted">{t('Act_Nothing')}</p>
        ) : (
          <ul className="space-y-3">
            {channels.map((channel) => (
              <li key={`${channel.voice}-${channel.name}`} className="space-y-1.5">
                <p className="flex items-center gap-2">
                  {channel.voice ? (
                    <Icon name="voice" className="size-4.5 text-text-subtle" />
                  ) : (
                    <span aria-hidden="true" className="w-4.5 text-center text-text-subtle">
                      #
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium">{channel.name}</span>
                  <span className="text-small text-text-muted tabular-nums">
                    {[
                      channel.voiceSeconds > 0 && format.seconds(channel.voiceSeconds),
                      channel.messages > 0 && t('Rec_Messages', format.number(channel.messages)),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </p>
                <Bar value={weight(channel) / most} />
              </li>
            ))}
          </ul>
        )}
      </Block>
      <p className="text-small text-text-subtle">
        {trackingSince ? t('Act_Since', format.date(trackingSince)) : t('Act_NotStarted')} {t('Prof_OnlyYou')}
      </p>
    </>
  );
}
