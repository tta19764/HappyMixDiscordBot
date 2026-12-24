import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Activity, type idleChoices, periods } from '../../src/admin/Activity';
import { Cleanup } from '../../src/admin/Cleanup';
import { Head } from '../../src/admin/parts';
import { useServer, useText } from '../../src/server';
import { BackButton, Screen, Segments } from '../../src/ui';

const tabs = {
  overview: 'Act_Overview',
  members: 'Act_Members',
  channels: 'Act_Channels',
  cleanup: 'Act_Cleanup',
} as const;
type Tab = keyof typeof tabs;
type Period = `${keyof typeof periods}`;

/** Who and which channels are active, and removing those that aren't. */
export default function ActivityScreen() {
  const t = useText();
  const { queries } = useServer();
  const { tab: asked = '' } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(asked in tabs ? (asked as Tab) : 'overview');
  const [period, setPeriod] = useState<Period>('30');
  const [days, setDays] = useState<(typeof idleChoices)[number]>('30');
  const cleaning = tab === 'cleanup';
  const activity = useQuery({ ...queries.activity(periods[period]), enabled: !cleaning });
  const idle = useQuery({ ...queries.idle(Number(days)), enabled: cleaning });
  return (
    <Screen onRefresh={cleaning ? idle.refetch : activity.refetch}>
      <BackButton to="/more" />
      <Head title={t('Activity_Title')} lead={t('Act_Lead')} />
      <Segments
        value={tab}
        onChange={setTab}
        options={(Object.keys(tabs) as Tab[]).map((value) => ({ value, label: t(tabs[value]) }))}
      />
      {cleaning ? (
        <Cleanup query={idle} days={days} onDays={setDays} />
      ) : (
        <>
          <Segments
            value={period}
            onChange={setPeriod}
            options={(['7', '30', '90', 'all'] as const).map((value) => ({ value, label: t(`Act_Period_${value}`) }))}
          />
          <Activity query={activity} days={periods[period] ?? 90} tab={tab} onTab={setTab} />
        </>
      )}
    </Screen>
  );
}
