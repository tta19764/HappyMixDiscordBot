import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { type PushChoices, savePushChoices } from '@/api/generated';
import { schemes, schemeText } from '@/lib/schemes';
import { outsideBar } from '@/shell/bar';
import { ChooseBar, useBar, useWaiting } from '../../../src/bar';
import { MenuRow } from '../../../src/MenuRow';
import { useOpen } from '../../../src/open';
import { Select } from '../../../src/pickers';
import { usePins } from '../../../src/pins';
import { canPush, turnOffPush, turnOnPush } from '../../../src/push';
import { pushKinds, withKind } from '../../../src/pushKinds';
import { pushQuery, serversQuery } from '../../../src/queries';
import { useServer, useText } from '../../../src/server';
import { setLanguage, setOthersLooks, setServer, setTheme, signOut, useSettings } from '../../../src/session';
import { type Language, languages } from '../../../src/text';
import {
  Button,
  Card,
  Icon,
  PersonName,
  Picture,
  Rows,
  Screen,
  Segments,
  Sheet,
  SiteButton,
  Toggle,
  Txt,
  useToast,
} from '../../../src/ui';

export default function More() {
  const t = useText();
  const { language, theme, othersLooks } = useSettings();
  const { server, session, person } = useServer();
  const cache = useQueryClient();
  const bar = useBar();
  const waitingOn = useWaiting();
  const [choosing, setChoosing] = useState(false);
  const { pins } = usePins();
  const open = useOpen();
  const areas = outsideBar(bar.areas, bar.pages);
  const { data: servers = [] } = useQuery(serversQuery);
  const [leaving, setLeaving] = useState(false);
  const me = person(session.userId);
  return (
    <Screen>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push('/me')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}
      >
        <Picture id={me.id} name={me.name} url={me.avatarUrl} size={52} />
        <View style={{ flex: 1 }}>
          <PersonName id={me.id} size="title" />
          <Txt size="small" tone="muted">
            {server.name}
          </Txt>
        </View>
        <Icon name="next" size={16} />
      </Pressable>
      {pins.length > 0 && (
        <>
          <Txt size="heading">{t('Pinned')}</Txt>
          <Rows>
            {pins.map((pin) => (
              <MenuRow key={pin.path} icon="pin" title={pin.label} onPress={() => open(pin.path)} />
            ))}
          </Rows>
        </>
      )}
      <Rows>
        <MenuRow icon="search" title={t('Search')} onPress={() => router.push('/search')} />
        {areas
          .filter(({ key }) => key !== 'admin')
          .flatMap((area) =>
            area.pages.map((page) => (
              <MenuRow
                key={page.href}
                icon={page.icon}
                title={t(page.label)}
                count={waitingOn(page)}
                onPress={() => open(page.href)}
              />
            )),
          )}
        <MenuRow icon="help" title={t('Help')} onPress={() => router.push('/help')} />
      </Rows>
      {areas
        .filter(({ key }) => key === 'admin')
        .map((area) => (
          <View key={area.key} style={{ gap: 10 }}>
            <Txt size="heading">{t(area.label)}</Txt>
            <Rows>
              {area.pages.map((page) => (
                <MenuRow
                  key={page.href}
                  icon={page.icon}
                  title={t(page.label)}
                  count={waitingOn(page)}
                  onPress={() => open(page.href)}
                />
              ))}
            </Rows>
          </View>
        ))}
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
          onChange={(value) => {
            setLanguage(value);
            // Much of what the server sends is in the reader's language.
            void cache.invalidateQueries();
          }}
          options={(Object.keys(languages) as Language[]).map((value) => ({ value, label: languages[value] }))}
        />
        <Txt bold>{t('Theme')}</Txt>
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Theme')}
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'system', label: t('Theme_System') },
              ...schemes.map((scheme) => ({ value: scheme.value, label: t(schemeText(scheme)) })),
            ]}
          />
        </View>
        <Button icon="settings" onPress={() => setChoosing(true)}>
          {t('Bar_Title')}
        </Button>
        <ChooseBar open={choosing} close={() => setChoosing(false)} />
        <Toggle label={t('Looks_Others')} hint={t('Looks_OthersHint')} value={othersLooks} onChange={setOthersLooks} />
      </Card>
      {canPush && <Push />}
      <SiteButton path="">{t('Mobile_OpenSite')}</SiteButton>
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

/** Notifications of this phone, and what comes to all phones of this person. */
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
  const [choosing, setChoosing] = useState(false);
  if (!push?.available) return null;
  const denied = change.data === 'denied';
  return (
    <Card style={{ gap: 10 }}>
      <Toggle
        label={t('Mobile_Push')}
        hint={push.choices.repeats ? undefined : t('Mobile_PushHint')}
        value={change.isPending ? change.variables : push.on}
        disabled={change.isPending}
        onChange={(on) => change.mutate(on)}
      />
      {(denied || change.data === 'failed' || change.isError) && (
        <Txt size="small" tone="danger">
          {t(denied ? 'Mobile_PushDenied' : 'Mobile_PushFailed')}
        </Txt>
      )}
      {denied && (
        <Button icon="settings" onPress={() => void Linking.openSettings()}>
          {t('Settings')}
        </Button>
      )}
      {push.on && <Button onPress={() => setChoosing(true)}>{t('Mobile_PushKinds')}</Button>}
      <Kinds open={choosing} close={() => setChoosing(false)} choices={push.choices} />
    </Card>
  );
}

/** Which kinds of notices come to the phones. */
function Kinds({ open, close, choices }: { open: boolean; close: () => void; choices: PushChoices }) {
  const t = useText();
  const toast = useToast();
  const cache = useQueryClient();
  const { data: servers = [] } = useQuery(serversQuery);
  const save = useMutation({
    // One after another, so the last choice is the one that stays.
    scope: { id: 'push-choices' },
    mutationFn: (body: PushChoices) => savePushChoices({ body, throwOnError: true }),
    onError: () => {
      toast({ text: t('Error_Save'), bad: true });
      void cache.invalidateQueries({ queryKey: pushQuery.queryKey });
    },
  });
  // From the newest choices and not from what is drawn: two quick presses may come before the screen is drawn again.
  const choose = (change: (now: PushChoices) => PushChoices) => {
    const now = cache.getQueryData(pushQuery.queryKey);
    if (!now) return;
    const next = change(now.choices);
    cache.setQueryData(pushQuery.queryKey, { ...now, choices: next });
    save.mutate(next);
  };
  const administrator = servers.some((item) => item.administrator);
  return (
    <Sheet open={open} close={close} title={t('Mobile_PushKinds')}>
      {pushKinds.map(
        ({ kind, label, hint }) =>
          (kind !== 'admin' || administrator) && (
            <Toggle
              key={kind}
              label={t(label)}
              hint={hint && t(hint)}
              value={choices.kinds.includes(kind)}
              onChange={(on) => choose((now) => withKind(now, kind, on))}
            />
          ),
      )}
      <Toggle
        label={t('Mobile_PushRepeats')}
        hint={t('Mobile_PushRepeatsHint')}
        value={choices.repeats}
        onChange={(repeats) => choose((now) => ({ ...now, repeats }))}
      />
      <Button onPress={close}>{t('Close')}</Button>
    </Sheet>
  );
}
