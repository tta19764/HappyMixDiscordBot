import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { Empty, inputClass, Loaded, useChange } from './parts';

/** Posts something in a Discord channel where both the member and HappyMix may write. */
export function ChannelSheet({
  title,
  lead,
  send,
  close,
  refresh = [],
  children,
}: {
  title: string;
  lead: string;
  send: (channelId: string) => Promise<unknown>;
  close: () => void;
  /** What a post changes in HappyMix itself. */
  refresh?: string[][];
  /** What else can be chosen, above the channels. */
  children?: ReactNode;
}) {
  const t = useText();
  const { queries } = useServer();
  const channels = useQuery(queries.clipChannels);
  const [channel, setChannel] = useState<string>();
  const [text, setText] = useState('');
  const chosen = channels.data?.find(({ id }) => id === channel);
  const post = useChange<void>({
    refresh,
    send: () => send(channel ?? ''),
    done: () => t('Clp_Posted', `#${chosen?.name}`),
    after: close,
  });
  const search = text.trim().toLocaleLowerCase();
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={title}
      description={lead}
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
      {children}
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
