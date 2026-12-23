import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { canPush, turnOffPush, turnOnPush } from '../../../src/push';
import { pushQuery, serversQuery } from '../../../src/queries';
import { useServer, useText } from '../../../src/server';
import { setLanguage, setServer, setTheme, signOut, useSettings } from '../../../src/session';
import { type Language, languages } from '../../../src/text';
import { themes } from '../../../src/theme';
import { Button, Card, Icon, Picture, Rows, Screen, Segments, SiteButton, Toggle, Txt } from '../../../src/ui';

const pages = [
  ['/groups', 'Area_Groups', 'groups'],
  ['/calendar', 'Calendar_Title', 'calendar'],
  ['/parcels', 'Parcels_Title', 'parcel'],
] as const;
const themeNames = { system: 'Theme_System', dark: 'Theme_Dark', light: 'Theme_Light' } as const;

export default function More() {
  const t = useText();
  const { language, theme } = useSettings();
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
      <Rows>
        {pages.map(([href, label, icon]) => (
          <Pressable
            key={label}
            accessibilityRole="link"
            onPress={() => router.push(href)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, paddingHorizontal: 16 }}
          >
            <Icon name={icon} />
            <Txt style={{ flex: 1 }}>{t(label)}</Txt>
            <Icon name="next" size={16} />
          </Pressable>
        ))}
      </Rows>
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
      {canPush && <Push />}
      <Card style={{ gap: 10 }}>
        <Txt tone="muted">{t('Mobile_SiteHint')}</Txt>
        <SiteButton path="">{t('Mobile_OpenSite')}</SiteButton>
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

/** Notifications of this phone. What kinds of them show is Android's own setting. */
function Push() {
  const t = useText();
  const cache = useQueryClient();
  const { data: push } = useQuery(pushQuery);
  const change = useMutation({
    mutationFn: async (on: boolean) => {
      if (on) return turnOnPush(t);
      await turnOffPush();
      return 'off';
    },
    onSettled: () => cache.invalidateQueries({ queryKey: pushQuery.queryKey }),
  });
  if (!push?.available) return null;
  const denied = change.data === 'denied';
  return (
    <Card style={{ gap: 10 }}>
      <Toggle
        label={t('Mobile_Push')}
        hint={t('Mobile_PushHint')}
        value={change.isPending ? change.variables : push.on}
        disabled={change.isPending}
        onChange={(on) => change.mutate(on)}
      />
      {(denied || change.data === 'failed' || change.isError) && (
        <Txt size="small" tone="danger">
          {t(denied ? 'Mobile_PushDenied' : 'Mobile_PushFailed')}
        </Txt>
      )}
      {(push.on || denied) && (
        <Button icon="settings" onPress={() => void Linking.openSettings()}>
          {t('Mobile_PushKinds')}
        </Button>
      )}
    </Card>
  );
}
