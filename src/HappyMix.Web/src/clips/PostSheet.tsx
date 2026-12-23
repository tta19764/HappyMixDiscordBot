import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type ClipItem, postClip } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

/** Shares a clip in a Discord channel where both the member and HappyMix may write. */
export function PostSheet({ clip, close }: { clip: ClipItem; close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const channels = useQuery(queries.clipChannels);
  const [channel, setChannel] = useState<string>();
  const [text, setText] = useState('');
  const chosen = channels.data?.find(({ id }) => id === channel);
  const post = useChange<void>({
    refresh: [],
    send: () =>
      postClip({
        path: { guildId: server.id, clipId: clip.id },
        body: { channelId: channel ?? '' },
        throwOnError: true,
      }),
    done: () => t('Clp_Posted', `#${chosen?.name}`),
    after: close,
  });
  const search = text.trim().toLocaleLowerCase();
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t('Clp_Post')}
      description={t('Clp_PostLead')}
      footer={
        <div className="flex gap-2">
          <Button
            variant="primary"
            className="min-w-0 flex-1"
            busy={post.isPending}
            disabled={!chosen}
            onClick={() => post.mutate()}
          >
            <span className="truncate">{chosen ? t('Clp_PostIn', `#${chosen.name}`) : t('Clp_PickChannel')}</span>
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <Loaded query={channels} skeleton="h-60">
        {(list) =>
          list.length === 0 ? (
            <Empty title={t('Clp_NoChannels')} />
          ) : (
            <>
              {list.length > 8 && (
                <input
                  type="search"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  aria-label={t('Clp_FindChannel')}
                  placeholder={t('Clp_FindChannel')}
                  className={cn(inputClass, 'mb-3')}
                />
              )}
              <ul className="space-y-2">
                {list
                  .filter(({ name }) => name.toLocaleLowerCase().includes(search))
                  .map(({ id, name }) => (
                    <li key={id}>
                      <button
                        type="button"
                        aria-pressed={channel === id}
                        onClick={() => setChannel(id)}
                        className="flex min-h-11 w-full items-center gap-2 rounded-control border border-border-strong px-3 text-left font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover aria-pressed:border-brand aria-pressed:bg-surface-2"
                      >
                        <span aria-hidden="true" className="text-text-subtle">
                          #
                        </span>
                        <span className="min-w-0 truncate">{name}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          )
        }
      </Loaded>
    </Sheet>
  );
}
