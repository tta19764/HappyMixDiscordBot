import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Jobs, Limits, Queues } from '../../src/admin/Developer';
import { Head, Note } from '../../src/admin/parts';
import { useServer, useText } from '../../src/server';
import { BackButton, Button, Screen, Segments, Txt } from '../../src/ui';

const tabs = {
  jobs: ['Dev_Jobs', 'Dev_JobsHelp'],
  queues: ['Dev_Queues', 'Dev_QueuesHelp'],
  limits: ['Dev_Limits', 'Dev_LimitsHelp'],
} as const;
type Tab = keyof typeof tabs;

/** The whole bot, for its owners. */
export default function Developer() {
  const t = useText();
  const { session } = useServer();
  const { tab: asked = '' } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(asked in tabs ? (asked as Tab) : 'jobs');
  return (
    <Screen>
      <BackButton to="/more" />
      <Head title={t('Dev_Title')} lead={session.botOwner ? t('Dev_Intro') : undefined} />
      {session.botOwner ? (
        <>
          <Button icon="settings" onPress={() => router.push('/bot-settings' as Href)}>
            {t('Bot_Title')}
          </Button>
          <Segments
            value={tab}
            onChange={setTab}
            options={(Object.keys(tabs) as Tab[]).map((value) => ({ value, label: t(tabs[value][0]) }))}
          />
          <Txt tone="muted">{t(tabs[tab][1])}</Txt>
          {tab === 'jobs' && <Jobs />}
          {tab === 'queues' && <Queues />}
          {tab === 'limits' && <Limits />}
        </>
      ) : (
        <Note>{t('Dev_OwnersOnly')}</Note>
      )}
    </Screen>
  );
}
