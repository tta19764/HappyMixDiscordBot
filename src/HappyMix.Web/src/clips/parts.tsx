import { useState } from 'react';
import { toast } from 'sonner';
import { type ClipItem, deleteClip, markClip } from '@/api/generated';
import type { ClipSearch } from '@/clips/choice';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { IconButton } from '@/components/ui';
import { type Action, ActionMenu, Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { PostSheet } from './PostSheet';

const kinds = { mine: 'star', favorite: 'trophy' } as const satisfies Record<string, IconName>;

/** One's own favorite and the server's, both on or off with one press. */
export function Favorites({ clip, search }: { clip: ClipItem; search: ClipSearch }) {
  const t = useText();
  const { server, queries } = useServer();
  const change = useChange<{ kind: keyof typeof kinds; on: boolean }>({
    // The list isn't read again: a clip that is no favorite any more stays where it is until the list is opened again.
    refresh: [['home', 'clips']],
    send: ({ kind, on }) =>
      markClip({
        path: { guildId: server.id, clipId: clip.id },
        body: { server: kind === 'favorite', favorite: on },
        throwOnError: true,
      }),
    show: ({ kind, on }, set) => {
      const mark = (item: ClipItem) => (item.id === clip.id ? { ...item, [kind]: on } : item);
      set(queries.clipList(search), (all) => ({
        ...all,
        pages: all.pages.map((page) => ({ ...page, clips: page.clips.map(mark) })),
      }));
      set(queries.clip(clip.id), mark);
    },
  });
  return (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(kinds) as (keyof typeof kinds)[]).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={clip[kind]}
          title={t(kind === 'mine' ? 'Clp_MineHint' : 'Clp_ServerHint')}
          onClick={() => change.mutate({ kind, on: !clip[kind] })}
          className={cn(
            'icon-host flex min-h-9.5 min-w-0 items-center justify-center gap-2 rounded-control border border-border-strong px-2 text-small font-medium text-text-muted transition-colors duration-120 hover:border-border-hover hover:bg-hover max-md:min-h-11',
            'aria-pressed:border-c-amber aria-pressed:bg-warn-tint aria-pressed:text-warn',
          )}
        >
          <Icon name={kinds[kind]} className="size-4.5 shrink-0" />
          <span className="truncate">{t(kind === 'mine' ? 'Clp_Mine' : 'Clp_Server')}</span>
        </button>
      ))}
    </div>
  );
}

/** The less common things to do with a clip. */
export function ClipMenu({ clip, gone }: { clip: ClipItem; gone?: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [open, setOpen] = useState<'post' | 'delete'>();
  const close = () => setOpen(undefined);
  const visit = (url: string) => void window.open(url, '_blank', 'noopener,noreferrer');
  const remove = useChange<void>({
    refresh: [['clips'], ['home', 'clips']],
    send: async () => {
      const { data } = await deleteClip({ path: { guildId: server.id, clipId: clip.id }, throwOnError: true });
      toast.success(t(data.messageDeleted ? 'Clp_Deleted' : 'Clp_DeletedOnly'));
    },
    after: () => {
      close();
      gone?.();
    },
  });
  const actions: Action[] = [
    { label: t('Clp_Post'), icon: 'bell', onSelect: () => setOpen('post') },
    { label: t('Clp_Outplayed'), icon: 'external', onSelect: () => visit(clip.url) },
    { label: t('Clp_Message'), icon: 'external', onSelect: () => visit(clip.messageUrl) },
  ];
  if (server.administrator)
    actions.push({ label: t('Clp_Delete'), icon: 'close', onSelect: () => setOpen('delete'), danger: true });
  return (
    <>
      <ActionMenu
        trigger={
          <IconButton label={t('Clp_More')} className="border-border">
            <Icon name="more" />
          </IconButton>
        }
        actions={actions}
      />
      {open === 'post' && <PostSheet clip={clip} close={close} />}
      {open === 'delete' && (
        <Confirm
          open
          close={close}
          title={t('Clp_DeleteAsk')}
          action={t('Clp_Delete')}
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
        >
          <p>{t('Clp_DeleteBody')}</p>
        </Confirm>
      )}
    </>
  );
}
