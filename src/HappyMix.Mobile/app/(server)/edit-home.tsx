import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type HomeLayout, type HomeLayoutInput, saveDefaultHomeLayout, saveHomeLayout } from '@/api/generated';
import { availableItems, yoursItems } from '@/home/words';
import { useChange } from '../../src/changes';
import { isBlock } from '../../src/home/blocks';
import { LoadedPage } from '../../src/LoadedPage';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { BackButton, Button, Card, IconButton, Screen, Toggle, Txt } from '../../src/ui';

/** Which blocks Home has and in which order; the site shows the same. */
export default function EditHome() {
  const { queries } = useServer();
  return (
    <LoadedPage query={useQuery(queries.layout)} back="/">
      {(layout) => <Edit layout={layout} />}
    </LoadedPage>
  );
}

function Edit({ layout }: { layout: HomeLayout }) {
  const t = useText();
  const { server, queries } = useServer();
  const { data: yours } = useQuery(queries.yours);
  const [order, setOrder] = useState(layout.order);
  const [hidden, setHidden] = useState(layout.hidden);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const path = { guildId: server.id };
  const send = (body: HomeLayoutInput) => saveHomeLayout({ path, body, throwOnError: true });
  // Whether sliders move on their own is a choice for the site; it goes back as it came.
  const mine = { order, hidden, slidersMove: layout.slidersMove };
  const save = useChange<'mine' | 'server' | 'reset'>({
    send: async (what) => {
      if (what === 'mine') return send(mine);
      if (what === 'server') await saveDefaultHomeLayout({ path, body: mine, throwOnError: true });
      // An administrator keeps seeing what they have just made the default.
      return send({ order: null, hidden: null });
    },
    done: (what) => t(what === 'server' ? 'EditHome_SavedForServer' : 'EditHome_Saved'),
    after: close,
    parts: [['home', 'layout']],
  });
  const known = order.filter(isBlock);
  const toggle = (key: string) =>
    setHidden(hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key]);
  const move = (from: number, to: number) => {
    const next: string[] = [...known];
    next.splice(to, 0, ...next.splice(from, 1));
    setOrder(next);
  };
  // Only tiles the person has; an administrator sets the default for everyone's.
  const items = server.administrator ? yoursItems : yours ? availableItems(yours) : [];
  return (
    <Screen
      footer={
        <Button kind="primary" busy={save.isPending} onPress={() => save.mutate('mine')}>
          {t('EditHome_Save')}
        </Button>
      }
    >
      <BackButton to="/" />
      <Txt size="title">{t('EditHome')}</Txt>
      {known.map((key, index) => {
        const name = t(`Block_${key}`);
        return (
          <Card key={key} style={{ paddingVertical: 6, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Toggle label={name} value={!hidden.includes(key)} onChange={() => toggle(key)} />
              </View>
              <View style={{ width: 44 }}>
                {index > 0 && (
                  <IconButton icon="up" label={t('EditHome_Up', name)} onPress={() => move(index, index - 1)} />
                )}
              </View>
              <View style={{ width: 44 }}>
                {index < known.length - 1 && (
                  <IconButton icon="chevron" label={t('EditHome_Down', name)} onPress={() => move(index, index + 1)} />
                )}
              </View>
            </View>
            {key === 'yours' &&
              !hidden.includes(key) &&
              items.map((item) => (
                <View key={item} style={{ paddingLeft: 16, paddingRight: 88 }}>
                  <Toggle
                    label={t(`Item_${item}` as TextKey)}
                    value={!hidden.includes(`yours:${item}`)}
                    onChange={() => toggle(`yours:${item}`)}
                  />
                </View>
              ))}
          </Card>
        );
      })}
      {layout.source === 'member' && (
        <Button disabled={save.isPending} onPress={() => save.mutate('reset')}>
          {t('EditHome_Reset')}
        </Button>
      )}
      {server.administrator && (
        <>
          <Button disabled={save.isPending} onPress={() => save.mutate('server')}>
            {t('EditHome_ForServer')}
          </Button>
          <Txt size="small" tone="subtle">
            {t('EditHome_ForServerHelp')}
          </Txt>
        </>
      )}
    </Screen>
  );
}
