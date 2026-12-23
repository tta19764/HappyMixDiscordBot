import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useEffect } from 'react';
import { removePhonePush, savePhonePush } from '@/api/generated';
import { readLink } from './links';
import { pushQuery, serversQuery } from './queries';
import { useServer, useText } from './server';
import { onForget, setServer, useSettings } from './session';
import { storage } from './storage';
import type { T, TextKey } from './text';

export type PushResult = 'on' | 'denied' | 'failed';

export const canPush = true;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Android's categories, which people switch in the phone's settings. PhonePushes.ChannelOf picks one for each notice. */
const channels: Record<string, TextKey> = {
  events: 'Events',
  votes: 'Mobile_PushVotes',
  groups: 'Area_Groups',
  parcels: 'Parcels_Title',
  other: 'Mobile_PushOther',
};

const save = (t: T, address: unknown) =>
  savePhonePush({ body: { address: String(address), language: t.language }, throwOnError: true });

// The next person on this phone gets nothing of this one, even when signing out had no connection.
onForget(() => Notifications.unregisterForNotificationsAsync());

/** Asks Android if needed and gives HappyMix this phone's address. */
export async function turnOnPush(t: T): Promise<PushResult> {
  try {
    // Android 13 asks the person only once there is a category.
    for (const [id, name] of Object.entries(channels))
      await Notifications.setNotificationChannelAsync(id, {
        name: t(name),
        importance: Notifications.AndroidImportance[id === 'other' ? 'LOW' : 'HIGH'],
      });
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return 'denied';
    // Fails in an app that was built without google-services.json.
    const { data } = await Notifications.getDevicePushTokenAsync();
    await save(t, data);
    await storage.set('push', 'on');
    return 'on';
  } catch {
    return 'failed';
  }
}

export async function turnOffPush() {
  await removePhonePush({ throwOnError: true });
  await storage.set('push', 'off');
}

/** Asks once after signing in, keeps the address and language current, and opens what a notification is about. */
export function usePush() {
  const t = useText();
  const { site } = useSettings();
  const { server } = useServer();
  const cache = useQueryClient();
  const available = useQuery(pushQuery).data?.available === true;
  const { data: servers } = useQuery(serversQuery);
  const opened = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!available) return;
    let gone = false;
    const refresh = async () => {
      if (gone || (await storage.get('push')) === 'off') return;
      // Whoever says no isn't asked at every start.
      if ((await turnOnPush(t)) === 'denied') await storage.set('push', 'off');
      await cache.invalidateQueries({ queryKey: pushQuery.queryKey });
    };
    void refresh();
    // Asking for the address calls this too, so it only saves what it is given.
    const watch = Notifications.addPushTokenListener(({ data }) => {
      void storage.get('push').then((now) => {
        if (!gone && now === 'on') return save(t, data).catch(() => undefined);
      });
    });
    return () => {
      gone = true;
      watch.remove();
    };
  }, [available, t, cache]);

  useEffect(() => {
    const data = opened?.notification.request.content.data;
    if (!data || !servers) return;
    const url = typeof data.url === 'string' ? data.url : '';
    const serverId = readLink(url).serverId ?? data.guildId;
    // The screens start anew for another server; this runs again there.
    if (serverId !== server.id && servers.some((item) => item.id === serverId)) {
      setServer(String(serverId));
      return;
    }
    Notifications.clearLastNotificationResponse();
    if (!url.startsWith('/') || serverId !== server.id) return;
    const { screen } = readLink(url);
    if (screen) router.push(screen);
    else void openBrowserAsync(`${site}${url}`);
  }, [opened, servers, server.id, site]);
}
