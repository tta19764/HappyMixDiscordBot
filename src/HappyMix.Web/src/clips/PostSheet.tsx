import { type ClipItem, postClip } from '@/api/generated';
import { useText } from '@/lib/useText';
import { ChannelSheet } from '@/plan/ChannelSheet';
import { useServer } from '@/shell/ServerContext';

/** Shares a clip in a Discord channel. */
export function PostSheet({ clip, close }: { clip: ClipItem; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  return (
    <ChannelSheet
      title={t('Clp_Post')}
      lead={t('Clp_PostLead')}
      send={(channelId) =>
        postClip({ path: { guildId: server.id, clipId: clip.id }, body: { channelId }, throwOnError: true })
      }
      close={close}
    />
  );
}
