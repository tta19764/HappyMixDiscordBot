import { useEffect, useRef, useState } from 'react';
import { useServer } from '@/shell/ServerContext';

/** Plays one sound at a time in the browser, not in Discord. */
export function usePlayer() {
  const { server } = useServer();
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState<string>();
  useEffect(() => () => audio.current?.pause(), []);
  return {
    playing,
    toggle(id: string) {
      audio.current?.pause();
      if (playing === id) return setPlaying(undefined);
      const next = new Audio(`/api/v1/servers/${server.id}/soundpad/sounds/${id}/audio`);
      const stop = () => setPlaying((now) => (audio.current === next ? undefined : now));
      next.addEventListener('ended', stop);
      audio.current = next;
      setPlaying(id);
      next.play().catch(stop);
    },
  };
}
