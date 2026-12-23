import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { callSoundpadBot, type HomeSound, type HomeSoundpad, playSound } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { HeaderLink, Section } from './Section';

/** The most played sounds, played through the bot in the member's voice channel. */
export function SoundpadBlock({ data }: { data: HomeSoundpad }) {
  const t = useText();
  const cache = useQueryClient();
  const { server, queries } = useServer();
  const [wait, setWait] = useCountdown(data.cooldownLeft);
  const refresh = () => {
    for (const query of [queries.soundpad, queries.yours, queries.navigation, queries.voice])
      void cache.invalidateQueries({ queryKey: query.queryKey });
  };
  const failed = (error: Error) => {
    toast.error(error.message || t('Error_Save'));
    refresh();
  };
  const play = useMutation({
    mutationFn: (sound: HomeSound) =>
      playSound({ path: { guildId: server.id, soundId: sound.id }, throwOnError: true }),
    onSuccess: (_, sound) => {
      toast.success(t('Sound_Queued', sound.name));
      refresh();
    },
    onError: failed,
  });
  const call = useMutation({
    mutationFn: async () => (await callSoundpadBot({ path: { guildId: server.id }, throwOnError: true })).data,
    onSuccess: ({ channel }) => {
      toast.success(t('Sound_Joined', channel));
      refresh();
    },
    onError: failed,
  });
  // The server's answer brings the real waiting time; a new one starts the countdown again.
  useEffect(() => setWait(data.cooldownLeft), [data, setWait]);

  const ready = data.step === 'ready';
  const hint: Record<HomeSoundpad['step'], string> = {
    ready:
      wait > 0
        ? t('Sound_Wait', wait)
        : data.playing
          ? t('Sound_Playing', data.playing)
          : t('Sound_In', data.channel ?? ''),
    call: t('Sound_CallFirst'),
    joinVoice: t('Sound_JoinVoice'),
    joinBot: t('Sound_JoinBot', data.channel ?? ''),
    askAdmin: t('Sound_AskAdmin'),
  };
  return (
    <Section
      title="Block_soundpad"
      aside={<HeaderLink href={`/app/servers/${server.id}/soundpad`}>{t('Sound_All')}</HeaderLink>}
    >
      <Card className="p-4">
        <p className="icon-host flex items-center gap-2 text-small text-text-muted">
          <Icon name="sound" className={cn('size-4.5', ready && 'text-mint')} />
          <span className="min-w-0 flex-1">{hint[data.step]}</span>
        </p>
        {data.step === 'call' && (
          <Button variant="primary" className="mt-3 w-full" busy={call.isPending} onClick={() => call.mutate()}>
            {data.callPrice > 0 ? t('Sound_CallFor', t.count('Coins', data.callPrice)) : t('Sound_Call')}
          </Button>
        )}
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {data.sounds.map((sound) => {
            const now = data.playingId === sound.id;
            const price = sound.price > 0 ? t.count('Coins', sound.price) : t('Sound_Free');
            return (
              <li key={sound.id} aria-current={now || undefined} className="min-w-0">
                <button
                  type="button"
                  aria-label={t('Sound_Play', sound.name, price)}
                  title={sound.name}
                  disabled={!ready || wait > 0 || play.isPending}
                  onClick={() => play.mutate(sound)}
                  className={cn(
                    'flex min-h-12 w-full items-center gap-2.5 rounded-control border border-border bg-surface-2 px-2.5 py-1.5 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover active:translate-y-px disabled:pointer-events-none disabled:opacity-50',
                    now && 'sound-ring border-mint bg-mint-tint disabled:opacity-100',
                  )}
                >
                  {play.isPending && play.variables.id === sound.id ? (
                    <Spinner className="size-6" />
                  ) : (
                    <SoundPicture sound={sound} playing={now} />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-small font-medium">{sound.name}</span>
                    {now ? (
                      <PlayingNow />
                    ) : (
                      <span className="block truncate text-caption text-text-muted">{price}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
    </Section>
  );
}

export function Emoji({ text }: { text: string }) {
  // A server's own emoji is written as <:name:id>, or <a:name:id> when it moves.
  const custom = text.match(/^<a?:\w+:(\d+)>$/)?.[1];
  return custom ? (
    <img
      src={`https://cdn.discordapp.com/emojis/${custom}.webp?size=48`}
      alt=""
      loading="lazy"
      className="size-6 shrink-0 rounded-control object-cover"
    />
  ) : (
    <span aria-hidden="true" className="w-6 shrink-0 text-center text-lg/6">
      {text}
    </span>
  );
}

/** Bars that move while a sound plays. */
export function Bars({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex items-end', className)}>
      {[0, 1, 2, 3].map((bar) => (
        <span
          key={bar}
          className="sound-bar h-full origin-bottom bg-current"
          style={{ animationDelay: `${bar * -230}ms` }}
        />
      ))}
    </span>
  );
}

/** The line on a sound that everyone in the voice channel hears at the moment. */
export function PlayingNow() {
  const t = useText();
  return (
    <span className="flex items-center gap-1.5 text-caption font-medium text-mint">
      <Bars className="h-3 shrink-0 gap-0.5 *:w-0.5" />
      <span className="truncate">{t('Sound_Now')}</span>
    </span>
  );
}

/** A sound's picture, emoji or the usual icon; it bounces while the sound plays. */
export function SoundPicture({
  sound,
  playing = false,
}: {
  sound: { id: string; hasPicture?: boolean; emoji?: string | null };
  playing?: boolean;
}): ReactNode {
  const { server } = useServer();
  const picture = sound.hasPicture ? (
    <img
      src={`/api/v1/servers/${server.id}/soundpad/sounds/${sound.id}/picture`}
      alt=""
      loading="lazy"
      className="size-6 shrink-0 rounded-control object-cover"
    />
  ) : sound.emoji ? (
    <Emoji text={sound.emoji} />
  ) : (
    <Icon name="sound" className={cn('shrink-0', playing ? 'text-mint' : 'text-text-subtle')} />
  );
  return playing ? <span className="sound-bounce flex shrink-0">{picture}</span> : picture;
}

/** Seconds that count down to 0. */
export function useCountdown(start: number) {
  const [left, setLeft] = useState(start);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, setLeft] as const;
}
