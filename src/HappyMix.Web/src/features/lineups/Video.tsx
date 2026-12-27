import { Dialog } from '@base-ui/react/dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Lineup, type LineupsPage, saveLineup } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, IconButton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { InVideoList } from './InVideoList';
import { refresh } from './Library';
import { clock, inVideo } from './shapes';

/** The video in its site's own player. */
export function Video({
  lineup,
  page,
  title,
  close,
}: {
  lineup: Lineup | undefined;
  page: LineupsPage;
  title: string;
  close: () => void;
}) {
  const t = useText();
  return (
    <Dialog.Root open={lineup !== undefined} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/80 transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 top-1/2 z-40 mx-auto flex h-[min(56rem,100dvh)] w-full max-w-110 -translate-y-1/2 flex-col border border-border-strong bg-surface shadow-float outline-none transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0 md:h-[min(56rem,calc(100dvh-3rem))] md:rounded-card">
          <header className="flex items-center gap-2 py-2 pr-2 pl-4">
            <Dialog.Title className="min-w-0 flex-1 truncate text-heading font-semibold">{title}</Dialog.Title>
            <Dialog.Close render={<IconButton label={t('Close')} className="border-border" />}>
              <Icon name="close" />
            </Dialog.Close>
          </header>
          {lineup && <Player key={lineup.id} lineup={lineup} page={page} title={title} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const tikTok = 'https://www.tiktok.com';

/**
 * TikTok's player says which second it is at and goes to another one when told, but only after it has started
 * (https://developers.tiktok.com/doc/embed-player). So a lineup with a time starts the video by itself. A video that
 * starts itself is muted, and can be told otherwise only once it plays. Instagram's player can't do any of it: times are
 * only shown there.
 */
function Player({ lineup, page, title }: { lineup: Lineup; page: LineupsPage; title: string }) {
  const t = useText();
  const { server } = useServer();
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  /** Where to go as soon as the video has started. */
  const wanted = useRef(lineup.startsAt);
  const loud = useRef(false);
  const jumps = lineup.provider === 'tikTok' && lineup.embedUrl !== null;
  const [started, setStarted] = useState(jumps && lineup.startsAt !== null);
  const [now, setNow] = useState<number>();
  const [marking, setMarking] = useState(false);
  const all = inVideo(page.lineups, lineup);
  const tell = useCallback(
    (type: string, value?: number) =>
      frame.current?.contentWindow?.postMessage({ type, value, 'x-tiktok-player': true }, tikTok),
    [],
  );
  useEffect(() => {
    const hear = ({ origin, source, data }: MessageEvent) => {
      if (origin !== tikTok || !source || source !== frame.current?.contentWindow) return;
      if (data?.type === 'onPlayerReady') {
        ready.current = true;
        if (wanted.current !== null) tell('seekTo', wanted.current);
      }
      if (data?.type === 'onStateChange' && data.value === 1 && !loud.current) {
        loud.current = true;
        tell('unMute');
      }
      if (data?.type === 'onCurrentTime' && Number.isFinite(data.value?.currentTime))
        setNow(Math.floor(data.value.currentTime));
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [tell]);
  const go = (seconds: number) => {
    if (ready.current) {
      tell('seekTo', seconds);
      tell('play');
    } else {
      wanted.current = seconds;
      setStarted(true);
    }
  };
  const mark = useChange<{ lineup: Lineup; startsAt: number }>({
    refresh,
    send: ({ lineup: { id, map, side, kind, landing, throwFrom }, startsAt }) =>
      saveLineup({
        path: { guildId: server.id, id },
        body: { map, side, kind, landing: landing ?? '', throwFrom, startsAt },
        throwOnError: true,
      }),
  });
  const press = (one: Lineup) => {
    const { startsAt } = one;
    if (marking)
      return one.canEdit && now !== undefined ? () => mark.mutate({ lineup: one, startsAt: now }) : undefined;
    return startsAt === null ? undefined : () => go(startsAt);
  };
  return (
    <>
      {lineup.embedUrl ? (
        <iframe
          ref={frame}
          src={started ? lineup.embedUrl.replace('autoplay=0', 'autoplay=1') : lineup.embedUrl}
          title={title}
          allow="autoplay; fullscreen; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          className="min-h-0 w-full flex-1 border-0 bg-black"
        />
      ) : (
        <p className="flex-1 p-4 text-text-muted">{t('Ln_NoPlayer')}</p>
      )}
      {all.length > 1 && (
        <div className="max-h-2/5 shrink-0 overflow-y-auto px-3 pt-3">
          <InVideoList
            maps={page.maps}
            lineups={all}
            hint={marking ? t('Ln_SetTimesHint') : undefined}
            current={
              now === undefined ? undefined : all.findLast(({ startsAt }) => startsAt !== null && startsAt <= now)
            }
            {...(jumps && { press })}
            action={
              jumps &&
              all.some(({ canEdit }) => canEdit) && (
                <Button
                  aria-pressed={marking}
                  onClick={() => {
                    setMarking(!marking);
                    if (!marking && !ready.current) setStarted(true);
                  }}
                >
                  {marking && now !== undefined && <span className="tabular-nums">{clock(now)}</span>}
                  {t(marking ? 'Ln_SetTimesDone' : 'Ln_SetTimes')}
                </Button>
              )
            }
          />
        </div>
      )}
      <a
        href={lineup.url}
        target="_blank"
        rel="noreferrer"
        className="m-3 flex min-h-11 items-center justify-center rounded-control border border-border-strong font-medium hover:border-border-hover hover:bg-hover"
      >
        {t('Ln_OpenSite')}
      </a>
    </>
  );
}
