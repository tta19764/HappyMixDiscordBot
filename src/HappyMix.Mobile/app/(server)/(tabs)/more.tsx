import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';
import { serversQuery } from '../../../src/queries';
import { useServer, useText } from '../../../src/server';
import { setLanguage, setServer, setTheme, signOut, useSettings } from '../../../src/session';
import { type Language, languages } from '../../../src/text';
import { themes } from '../../../src/theme';
import { Button, Card, Picture, Screen, Segments, Txt } from '../../../src/ui';

const themeNames = { system: 'Theme_System', dark: 'Theme_Dark', light: 'Theme_Light' } as const;

export default function More() {
  const t = useText();
  const { site, language, theme } = useSettings();
  const { server, session, person } = useServer();
  const { data: servers = [] } = useQuery(serversQuery);
  const [leaving, setLeaving] = useState(false);
  const me = person(session.userId);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Picture id={me.id} name={me.name} url={me.avatarUrl} size={52} />
        <View style={{ flex: 1 }}>
          <Txt size="title" lines={1}>
            {me.name}
          </Txt>
          <Txt size="small" tone="muted">
            {server.name}
          </Txt>
        </View>
      </View>
      {servers.length > 1 && (
        <Card style={{ gap: 10 }}>
          <Txt bold>{t('SwitchServer')}</Txt>
          {servers.map((item) => (
            <Button key={item.id} selected={item.id === server.id} onPress={() => setServer(item.id)}>
              {item.name}
            </Button>
          ))}
        </Card>
      )}
      <Card style={{ gap: 10 }}>
        <Txt bold>{t('Language')}</Txt>
        <Segments
          value={language}
          onChange={setLanguage}
          options={(Object.keys(languages) as Language[]).map((value) => ({ value, label: languages[value] }))}
        />
        <Txt bold>{t('Theme')}</Txt>
        <Segments
          value={theme}
          onChange={setTheme}
          options={themes.map((value) => ({ value, label: t(themeNames[value]) }))}
        />
      </Card>
      <Card style={{ gap: 10 }}>
        <Txt tone="muted">{t('Mobile_SiteHint')}</Txt>
        <Button icon="external" onPress={() => void WebBrowser.openBrowserAsync(`${site}/app/servers/${server.id}`)}>
          {t('Mobile_OpenSite')}
        </Button>
      </Card>
      <Button
        kind="danger"
        icon="logout"
        busy={leaving}
        onPress={() => {
          setLeaving(true);
          void signOut();
        }}
      >
        {t('SignOut')}
      </Button>
    </Screen>
  );
}
