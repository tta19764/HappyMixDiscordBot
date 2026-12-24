import { useQuery } from '@tanstack/react-query';
import { saveBotSettings } from '@/api/generated';
import { LoadedPage } from '../../src/LoadedPage';
import { useServer, useText } from '../../src/server';
import { Settings } from '../../src/settings/Settings';

/** What the bot does on all its servers, for its owner. */
export default function BotSettings() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.botSettings);
  return (
    <LoadedPage query={query} back="/more">
      {(page) => (
        <Settings
          title={t('Bot_Title')}
          back="/more"
          page={{ ...page, roles: [], shop: [], soundpadBans: [], teams: [], defaultChannel: null }}
          send={(changes) => saveBotSettings({ path: { guildId: server.id }, body: { changes }, throwOnError: true })}
          parts={[['bot'], ['settings'], ['plan']]}
          link={{ label: t('Bot_ServerLink'), to: '/settings' }}
          onRefresh={query.refetch}
        />
      )}
    </LoadedPage>
  );
}
