import { useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { type Lineup, type LineupsPage, saveLineup } from '@/api/generated';
import { client } from '@/api/generated/client.gen';
import { jumps, order, playerUrl, shownAt, talk, tikTok, timed } from '@/features/lineups/player';
import { clock, inVideo } from '@/features/lineups/shapes';
import { useChange } from '../../changes';
import { visit } from '../../pictures';
import { useServer, useText } from '../../server';
import { Button, Sheet } from '../../ui';
import { InVideoList } from './InVideoList';
import { parts } from './Lineups';

/** A page around the player: it speaks only with the page it is in, which passes its words on to the app. */
const pageOf = (url: string) => `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html, body, iframe { margin: 0; width: 100%; height: 100%; border: 0; background: #000; overflow: hidden }</style>
<iframe src="${url.replaceAll('&', '&amp;')}" allow="autoplay; fullscreen; encrypted-media"
  referrerpolicy="strict-origin-when-cross-origin"></iframe>
<script>
  const player = document.querySelector('iframe').contentWindow;
  addEventListener('message', ({ origin, data }) => {
    if (origin === '${tikTok}') ReactNativeWebView.postMessage(JSON.stringify(data));
  });
</script>`;

/** TikTok's player inside the app. A lineup with a time starts the video by itself. */
export function Video({
  lineup,
  page,
  title,
  close,
}: {
  lineup: Lineup;
  page: LineupsPage;
  title: string;
  close: () => void;
}) {
  const t = useText();
  const { server } = useServer();
  const { width, height } = useWindowDimensions();
  const view = useRef<WebView<object>>(null);
  const [started, setStarted] = useState(lineup.startsAt !== null);
  const [now, setNow] = useState<number>();
  const [marking, setMarking] = useState(false);
  const [player] = useState(() =>
    talk(
      lineup.startsAt,
      (type, value) =>
        view.current?.injectJavaScript(`player.postMessage(${JSON.stringify(order(type, value))}, '${tikTok}'); true;`),
      setNow,
    ),
  );
  // The player refuses pages without an address, so the page gets the site's. Another object would load it again.
  const source = useMemo(
    () => ({ html: pageOf(playerUrl(lineup.embedUrl ?? '', started)), baseUrl: `${client.getConfig().baseUrl}/` }),
    [lineup.embedUrl, started],
  );
  const all = inVideo(page.lineups, lineup);
  const mark = useChange<{ lineup: Lineup; startsAt: number }>({
    parts,
    send: ({ lineup, startsAt }) =>
      saveLineup({
        path: { guildId: server.id, id: lineup.id },
        body: timed(lineup, startsAt),
        throwOnError: true,
      }),
  });
  const press = (one: Lineup) => {
    const { startsAt } = one;
    if (marking)
      return one.canEdit && now !== undefined ? () => mark.mutate({ lineup: one, startsAt: now }) : undefined;
    return startsAt === null ? undefined : () => void (player.go(startsAt) || setStarted(true));
  };
  return (
    <Sheet open close={close} title={title}>
      {lineup.embedUrl && jumps(lineup) && (
        <View style={{ height: Math.min((width - 40) * 1.6, height * 0.46), borderRadius: 8, overflow: 'hidden' }}>
          <WebView<object>
            ref={view}
            source={source}
            originWhitelist={['*']}
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            scrollEnabled={false}
            overScrollMode="never"
            style={{ flex: 1, backgroundColor: '#000000' }}
            onMessage={({ nativeEvent }) => player.hear(JSON.parse(nativeEvent.data))}
            onOpenWindow={({ nativeEvent }) => visit(nativeEvent.targetUrl)}
          />
        </View>
      )}
      {all.length > 1 && (
        <InVideoList
          maps={page.maps}
          lineups={all}
          hint={marking ? t('Ln_SetTimesHint') : undefined}
          current={shownAt(all, now)}
          press={press}
          action={
            all.some(({ canEdit }) => canEdit) && (
              <Button
                selected={marking}
                onPress={() => {
                  setMarking(!marking);
                  if (!marking && !player.ready()) setStarted(true);
                }}
              >
                {marking ? `${now === undefined ? '' : `${clock(now)}  `}${t('Ln_SetTimesDone')}` : t('Ln_SetTimes')}
              </Button>
            )
          }
        />
      )}
      <Button icon="external" onPress={() => visit(lineup.url)}>
        {t('Ln_OpenSite')}
      </Button>
      <Button onPress={close}>{t('Close')}</Button>
    </Sheet>
  );
}
