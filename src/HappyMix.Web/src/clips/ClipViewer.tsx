import { Dialog } from '@base-ui/react/dialog';
import { useQuery } from '@tanstack/react-query';
import type { KeyboardEvent } from 'react';
import type { ClipItem } from '@/api/generated';
import type { ClipSearch } from '@/clips/choice';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { IconButton, LinkButton, Skeleton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { useServer } from '@/shell/ServerContext';
import { ClipMenu, Favorites } from './parts';

/** A clip played large. The arrows go through the list behind it. */
export function ClipViewer({
  id,
  list,
  search,
  show,
}: {
  id: string;
  list: ClipItem[];
  search: ClipSearch;
  show: (id: string | undefined) => void;
}) {
  const t = useText();
  const { queries, person, format } = useServer();
  const index = list.findIndex((item) => item.id === id);
  // A link may lead to a clip that isn't in the list.
  const single = useQuery({ ...queries.clip(id), enabled: index < 0 });
  const clip = list[index] ?? single.data;
  const [before, after] = index < 0 ? [] : [list[index - 1], list[index + 1]];
  const author = clip && person(clip.authorId);
  const turn = (event: KeyboardEvent) => {
    // Not in the menu or the sheet opened from here, and the arrows belong to the video while it is in use.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.target instanceof HTMLVideoElement || event.target instanceof HTMLInputElement) return;
    const next = event.key === 'ArrowLeft' ? before : event.key === 'ArrowRight' ? after : undefined;
    if (next) show(next.id);
  };
  return (
    <Dialog.Root open onOpenChange={(next) => !next && show(undefined)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70 transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          onKeyDown={turn}
          className="fixed inset-x-0 top-1/2 z-40 mx-auto flex max-h-dvh w-full max-w-5xl -translate-y-1/2 flex-col overflow-y-auto border border-border-strong bg-surface shadow-float outline-none transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0 md:w-[calc(100%-3rem)] md:rounded-card"
        >
          <header className="flex items-center gap-2 py-2 pr-2 pl-4">
            <Dialog.Title className="min-w-0 flex-1 truncate text-heading font-semibold">
              {clip?.gameName ?? t('Clips_Title')}
            </Dialog.Title>
            {index >= 0 && (
              <>
                <IconButton
                  label={t('Slider_Previous')}
                  disabled={!before}
                  onClick={() => before && show(before.id)}
                  className="border-border"
                >
                  <Icon name="previous" />
                </IconButton>
                <IconButton
                  label={t('Slider_Next')}
                  disabled={!after}
                  onClick={() => after && show(after.id)}
                  className="border-border"
                >
                  <Icon name="next" />
                </IconButton>
              </>
            )}
            <Dialog.Close render={<IconButton label={t('Close')} className="border-border" />}>
              <Icon name="close" />
            </Dialog.Close>
          </header>
          {clip ? (
            <>
              <Player key={clip.id} clip={clip} />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
                <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                  <Avatar
                    id={clip.authorId}
                    name={author?.name ?? ''}
                    url={author?.avatarUrl ?? null}
                    className="size-9"
                  />
                  <span className="min-w-0">
                    <PersonName id={clip.authorId} className="font-medium" />
                    <span className="block text-small text-text-subtle">{format.ago(clip.postedAt)}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 max-sm:w-full">
                  <div className="min-w-0 flex-1 sm:w-80">
                    <Favorites clip={clip} search={search} />
                  </div>
                  <ClipMenu clip={clip} gone={() => show(undefined)} />
                </div>
              </div>
            </>
          ) : single.isError ? (
            <div className="p-6 text-center">
              <p className="font-medium">{t('Clp_Missing')}</p>
              <p className="mt-1 text-small text-text-muted">{t('Clp_MissingBody')}</p>
            </div>
          ) : (
            <Skeleton className="aspect-video w-full" />
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Player({ clip }: { clip: ClipItem }) {
  const t = useText();
  const frame = 'aspect-video max-h-[70dvh] w-full bg-black';
  if (clip.videoUrl)
    return (
      // biome-ignore lint/a11y/useMediaCaption: these are recordings of games, without any captions.
      <video
        controls
        autoPlay
        playsInline
        poster={clip.imageUrl ?? undefined}
        src={clip.videoUrl}
        aria-label={t('Clips_Open', clip.gameName, '')}
        className={frame}
      />
    );
  // Outplayed didn't tell where the video is, so it plays on its own page.
  return (
    <div className={`relative grid place-items-center ${frame}`}>
      {(clip.imageUrl ?? clip.gameImageUrl) && (
        <img
          src={clip.imageUrl ?? clip.gameImageUrl ?? ''}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-40"
        />
      )}
      <LinkButton variant="primary" href={clip.url} target="_blank" rel="noopener noreferrer" className="relative">
        <Icon name="play" />
        {t('Clp_Watch')}
      </LinkButton>
    </div>
  );
}
