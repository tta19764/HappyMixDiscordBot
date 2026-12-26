import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useChange } from './changes';
import { Choice } from './pickers';
import { useServer, useText } from './server';
import { Button, Empty, Input, Loaded, Sheet, Txt } from './ui';

/** Posts something in a Discord channel where both the member and HappyMix may write. */
export function ChannelSheet({
  title,
  lead,
  send,
  close,
  parts = [],
  children,
}: {
  title: string;
  lead: string;
  send: (channelId: string) => Promise<unknown>;
  close: () => void;
  /** What a post changes in HappyMix itself. */
  parts?: string[][];
  /** What else can be chosen, above the channels. */
  children?: ReactNode;
}) {
  const t = useText();
  const { queries } = useServer();
  const channels = useQuery(queries.clipChannels);
  const [channel, setChannel] = useState<string>();
  const [text, setText] = useState('');
  const chosen = channels.data?.find(({ id }) => id === channel);
  const search = text.trim().toLocaleLowerCase();
  const post = useChange<string>({
    parts,
    send,
    done: () => t('Clp_Posted', `#${chosen?.name}`),
    after: close,
  });
  return (
    <Sheet open close={close} title={title}>
      <Txt size="small" tone="muted">
        {lead}
      </Txt>
      {children}
      <Loaded query={channels}>
        {(list) => (
          <>
            {list.length === 0 && <Empty title={t('Clp_NoChannels')} />}
            {list.length > 8 && <Input label={t('Clp_FindChannel')} value={text} onChangeText={setText} />}
            {list
              .filter(({ name }) => name.toLocaleLowerCase().includes(search))
              .map(({ id, name }) => (
                <Choice key={id} label={`# ${name}`} selected={id === channel} onPress={() => setChannel(id)} />
              ))}
          </>
        )}
      </Loaded>
      <Button kind="primary" busy={post.isPending} disabled={!chosen} onPress={() => chosen && post.mutate(chosen.id)}>
        {chosen ? t('Clp_PostIn', `#${chosen.name}`) : t('Clp_PickChannel')}
      </Button>
    </Sheet>
  );
}
