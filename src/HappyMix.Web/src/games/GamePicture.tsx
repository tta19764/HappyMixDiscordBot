import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { cn } from '@/lib/cn';
import { useServer } from '@/shell/ServerContext';

/** A game's wide picture from Steam, in a frame of the same shape. New games keep theirs elsewhere, which the server knows. */
export function GamePicture({
  url,
  appId,
  className,
}: {
  url: string | null;
  appId?: string | null;
  className?: string;
}) {
  const { server } = useServer();
  const sources = [url, appId && `/api/v1/servers/${server.id}/game-pictures/${appId}`].filter(
    (source) => typeof source === 'string' && source !== '',
  );
  const [failed, setFailed] = useState(0);
  const source = sources[failed];
  return (
    <span
      className={cn(
        'grid aspect-460/215 shrink-0 place-items-center overflow-hidden bg-surface-2 text-text-subtle',
        className,
      )}
    >
      {source ? (
        <img
          key={source}
          src={source}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(failed + 1)}
          className="size-full object-cover"
        />
      ) : (
        <Icon name="games" />
      )}
    </span>
  );
}
