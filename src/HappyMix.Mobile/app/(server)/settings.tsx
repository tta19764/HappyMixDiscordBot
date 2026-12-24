import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { saveSettings } from '@/api/generated';
import { LoadedPage } from '../../src/LoadedPage';
import { useServer, useText } from '../../src/server';
import { Settings } from '../../src/settings/Settings';

/** The server's settings. */
export default function ServerSettings() {
  const t = useText();
  const { server, session, queries } = useServer();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const query = useQuery(queries.settings);
  return (
    <LoadedPage query={query} back="/more">
      {(page) => (
        <Settings
          key={section}
          section={section}
          title={t('Cfg_Title')}
          lead={t('Cfg_Lead')}
          back="/more"
          page={page}
          send={(changes) => saveSettings({ path: { guildId: server.id }, body: { changes }, throwOnError: true })}
          parts={[['settings'], ['details'], ['home'], ['navigation'], ['groups']]}
          link={session.botOwner ? { label: t('Bot_Title'), to: '/bot-settings' } : undefined}
          onRefresh={query.refetch}
        />
      )}
    </LoadedPage>
  );
}
