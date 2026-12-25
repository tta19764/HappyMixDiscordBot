import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useRef, useState } from 'react';
import { toast } from 'sonner';
import { type BackgroundsPage, removeBackground, renameBackground, type ServerBackground } from '@/api/generated';
import { client } from '@/api/generated/client.gen';
import { Icon } from '@/components/Icon';
import { Button, IconButton } from '@/components/ui';
import { Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { MovingPicture } from '@/people/Backdrop';
import { flat, moves } from '@/people/BackgroundPicker';
import { sceneSrc } from '@/people/card';
import { isVideo } from '@/people/video';
import { inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const VideoCut = lazy(() => import('@/people/VideoCut'));
const refresh = [['backgrounds'], ['cards'], ['members', 'all']];
const maxName = 40;

/** Backgrounds that everyone here can put on their profile. */
export function Backgrounds() {
  const t = useText();
  const { queries } = useServer();
  return (
    <section className="space-y-3 border-border border-t py-3">
      <div>
        <h3 className="font-medium">{t('Bg_Title')}</h3>
        <p className="max-w-prose text-small text-text-subtle">{t('Bg_Hint')}</p>
      </div>
      <Loaded query={useQuery(queries.backgrounds)} skeleton="h-24">
        {(page) => <Own page={page} />}
      </Loaded>
    </section>
  );
}

function Own({ page }: { page: BackgroundsPage }) {
  const t = useText();
  const { server } = useServer();
  const input = useRef<HTMLInputElement>(null);
  const [video, setVideo] = useState<File>();
  const [asked, setAsked] = useState<ServerBackground>();
  const add = useChange<File>({
    refresh,
    send: async (file) => {
      let kept: Blob = file;
      // Only a moving picture is sent as it is. Opening a file also tells whether it is a picture.
      const still = await flat(file).catch(() => {
        throw new Error(t('Set_NotPicture'));
      });
      if (!(await moves(file))) kept = still;
      if (kept.size > page.megabytes * 1024 * 1024) throw new Error(t('Card_TooLarge', page.megabytes));
      const name =
        file.name
          .replace(/\.[^.]+$/, '')
          .slice(0, maxName)
          .trim() || t('Set_Background');
      return client.post({
        url: `/api/v1/servers/${server.id}/backgrounds`,
        query: { name },
        body: kept,
        bodySerializer: null,
        headers: { 'Content-Type': kept.type || 'application/octet-stream' },
        throwOnError: true,
      });
    },
    done: 'Bg_Added',
  });
  const remove = useChange<ServerBackground>({
    refresh,
    send: ({ id }) => removeBackground({ path: { guildId: server.id, id }, throwOnError: true }),
    done: 'Bg_Removed',
    after: () => setAsked(undefined),
  });
  const left = page.max - page.own.length;
  return (
    <>
      {page.own.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {page.own.map((item) => (
            <li key={item.id} className="min-w-0 overflow-hidden rounded-card border border-border">
              <div className="aspect-2/1 bg-surface-2">
                <MovingPicture src={sceneSrc(server.id, item.id)} />
              </div>
              <div className="flex items-center gap-2 p-2">
                <Name item={item} />
                <IconButton label={t('Bg_Remove', item.name)} onClick={() => setAsked(item)}>
                  <Icon name="bin" />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        aria-label={t('Bg_Choose')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file && left <= 0) toast.error(t('Bg_Full'));
          else if (file && isVideo(file)) setVideo(file);
          else if (file) add.mutate(file);
          event.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button busy={add.isPending} disabled={left <= 0} onClick={() => input.current?.click()}>
          <Icon name="plus" />
          {t('Bg_Add')}
        </Button>
        <span className="text-small text-text-subtle">{t('Bg_Limits', page.megabytes, page.own.length, page.max)}</span>
      </div>
      {video && (
        <Suspense>
          <VideoCut
            file={video}
            megabytes={page.megabytes}
            onClose={() => setVideo(undefined)}
            onDone={(picture) => {
              setVideo(undefined);
              add.mutate(picture);
            }}
          />
        </Suspense>
      )}
      {asked && (
        <Confirm
          open
          close={() => setAsked(undefined)}
          title={t('Bg_RemoveAsk', asked.name)}
          action={t('Watch_Remove')}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(asked)}
        >
          <p>{t('Bg_RemoveBody')}</p>
        </Confirm>
      )}
    </>
  );
}

function Name({ item }: { item: ServerBackground }) {
  const t = useText();
  const { server } = useServer();
  const send = (name: string) =>
    renameBackground({ path: { guildId: server.id, id: item.id }, body: { name }, throwOnError: true });
  const change = useChange<string>({ refresh, send, done: 'Bg_Renamed', undo: () => () => send(item.name) });
  return (
    <input
      key={item.name}
      defaultValue={item.name}
      maxLength={maxName}
      aria-label={t('Bg_NameOf', item.name)}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      onBlur={({ currentTarget }) => {
        const name = currentTarget.value.trim();
        if (!name) currentTarget.value = item.name;
        else if (name !== item.name) change.mutate(name);
      }}
      className={cn(inputClass, 'min-w-0 flex-1')}
    />
  );
}
