import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { View } from 'react-native';
import { caught } from '../../src/Catch';
import { usePush } from '../../src/push';
import { serverQueries, serversQuery, sessionQuery } from '../../src/queries';
import { ServerProvider, useText } from '../../src/server';
import { signOut, useSettings } from '../../src/session';
import { useColors } from '../../src/theme';
import { Button, Empty, Loaded, Screen } from '../../src/ui';

function Push() {
  usePush();
  return null;
}

/** Everything of the server used last; the first one for someone new. */
export default function ServerLayout() {
  const t = useText();
  const colors = useColors();
  const { serverId } = useSettings();
  const session = useQuery(sessionQuery);
  const servers = useQuery(serversQuery);
  const chosen = servers.data?.find((item) => item.id === serverId) ?? servers.data?.[0];
  const details = useQuery({ ...serverQueries(chosen?.id ?? '').details, enabled: !!chosen });
  if (session.data && details.data)
    return (
      <ServerProvider key={details.data.id} server={details.data} session={session.data}>
        <Push />
        <Stack
          screenLayout={caught}
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
        />
      </ServerProvider>
    );
  const failed = [session, servers, details].find((query) => query.isError) ?? servers;
  return (
    <Screen>
      {servers.data?.length === 0 ? (
        <Empty title={t('NoServers_Title')} body={t('NoServers_Body')} />
      ) : (
        <Loaded query={{ ...failed, data: undefined } as typeof servers}>{() => null}</Loaded>
      )}
      <View>
        <Button kind="quiet" icon="logout" onPress={() => void signOut()}>
          {t('SignOut')}
        </Button>
      </View>
    </Screen>
  );
}
