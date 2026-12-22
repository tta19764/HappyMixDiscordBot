import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Note, PageHead } from '@/admin/parts';
import {
  callSoundpadBot,
  type SoundpadPage as Pad,
  type PadPlay,
  type PadSound,
  playSound,
  sendSoundpadBotAway,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card, IconButton, LinkButton } from '@/components/ui';
import { SoundPicture, useCountdown } from '@/home/SoundpadBlock';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { Empty, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { arrange, type Order, orders } from './sounds';
import { usePlayer } from './usePlayer';

const refresh = [['soundpad'], ['home'], ['navigation']];

/** The server's sounds, played by the bot in a voice channel. */
export function SoundpadPage() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.soundpadPage);
  return (
    <>
      <PageHead
        title={t('Pad_Title')}
        lead={t('Pad_Lead')}
        aside={
          server.administrator && (
            <LinkButton href={`/app/servers/${server.id}/settings/sounds`}>
              <Icon name="settings" />
              {t('Pad_Settings')}
            </LinkButton>
          )
        }
      />
      <Loaded query={query} skeleton="h-120">
        {(pad) =>
          !pad.enabled ? (
            <Empty title={t('Pad_Off')} body={t(server.administrator ? 'Pad_OffAdmin' : 'Pad_OffBody')} />
          ) : pad.banned ? (
            <Empty title={t('Pad_Banned')} body={pad.banReason ?? t('Pad_BannedBody')} />
          ) : (
            <Board pad={pad} />
          )
        }
      </Loaded>
    </>
  );
}

function Board({ pad }: { pad: Pad }) {
  const t = useText();
  const { server } = useServer();
  const [wait, setWait] = useCountdown(pad.cooldownLeft);
  // The server's answer brings the real waiting time.
  useEffect(() => setWait(pad.cooldownLeft), [pad, setWait]);
  const play = useChange<PadSound>({
    refresh,
    send: (sound) => playSound({ path: { guildId: server.id, soundId: sound.id }, throwOnError: true }),
    done: (sound) => t('Sound_Queued', sound.name),
  });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="min-w-0 space-y-5">
        <Stage pad={pad} wait={wait} />
        <Sounds
          sounds={pad.sounds}
          ready={pad.step === 'ready' && wait === 0 && !play.isPending}
          play={(sound) => play.mutate(sound)}
        />
      </div>
      <aside className="min-w-0 space-y-5">
        <Recent plays={pad.recent} />
        <Rules pad={pad} />
      </aside>
    </div>
  );
}

/** Where the bot is, what plays, and the one thing to do next. */
function Stage({ pad, wait }: { pad: Pad; wait: number }) {
  const t = useText();
  const { server } = useServer();
  const call = useChange<void>({
    refresh,
    send: () => callSoundpadBot({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Pad_Called',
  });
  const leave = useChange<void>({
    refresh,
    send: () => sendSoundpadBotAway({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Pad_Left',
  });
  const next = {
    ready: wait > 0 ? t('Sound_Wait', wait) : t('Pad_Ready'),
    call: t('Sound_CallFirst'),
    joinVoice: t('Sound_JoinVoice'),
    joinBot: t('Sound_JoinBot', pad.channel ?? ''),
    askAdmin: t('Sound_AskAdmin'),
  }[pad.step];
  return (
    <Card className={cn('p-4 md:p-5', pad.playing && 'border-mint')}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <span
          className={cn(
            'grid size-14 shrink-0 place-items-center rounded-card border border-border-strong bg-surface-2 text-text-subtle',
            pad.channel && 'border-mint bg-mint-tint text-mint',
          )}
        >
          {pad.playing ? <Bars /> : <Icon name={pad.channel ? 'voice' : 'sound'} className="size-7" />}
        </span>
        <div className="min-w-0 flex-1 basis-56" aria-live="polite">
          <p className="truncate text-heading font-semibold">
            {pad.playing
              ? t('Sound_Playing', pad.playing)
              : pad.channel
                ? t('Sound_In', pad.channel)
                : t('Pad_NotHere')}
          </p>
          <p className="text-small text-text-muted">{next}</p>
          {pad.channel && (
            <p className="mt-1 flex flex-wrap gap-x-4 text-small text-text-subtle">
              <span>{t.count('Pad_Listeners', pad.listeners)}</span>
              {pad.queued > 0 && <span>{t.count('Pad_Queue', pad.queued)}</span>}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
          {pad.step === 'call' && (
            <Button variant="primary" disabled={call.isPending} onClick={() => call.mutate()}>
              <Icon name="voice" />
              {pad.callPrice > 0 ? t('Sound_CallFor', t.count('Coins', pad.callPrice)) : t('Sound_Call')}
            </Button>
          )}
          {pad.maySendAway && (
            <Button disabled={leave.isPending} onClick={() => leave.mutate()}>
              <Icon name="logout" />
              {t('Pad_SendAway')}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Bars that move while a sound plays. */
function Bars() {
  return (
    <span aria-hidden="true" className="flex h-7 items-end gap-1">
      {[0, 1, 2, 3].map((bar) => (
        <span
          key={bar}
          className="sound-bar h-full w-1 origin-bottom bg-current"
          style={{ animationDelay: `${bar * -230}ms` }}
        />
      ))}
    </span>
  );
}

function Sounds({ sounds, ready, play }: { sounds: PadSound[]; ready: boolean; play: (sound: PadSound) => void }) {
  const t = useText();
  const { server } = useServer();
  const player = usePlayer();
  const [text, setText] = useState('');
  const [order, setOrder] = useState<Order>('plays');
  if (sounds.length === 0)
    return (
      <Empty title={t('Pad_NoSounds')} body={t(server.administrator ? 'Pad_NoSoundsAdmin' : 'Pad_NoSoundsBody')}>
        {server.administrator && (
          <LinkButton variant="primary" href={`/app/servers/${server.id}/settings/sounds`}>
            {t('Pad_AddSounds')}
          </LinkButton>
        )}
      </Empty>
    );
  const shown = arrange(sounds, text, order);
  return (
    <section aria-label={t('Sound_All')}>
      <div className="mb-3 flex gap-3">
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('Pad_Find')}
          placeholder={t('Pad_Find')}
          className={cn(inputClass, 'flex-1')}
        />
        <select
          value={order}
          onChange={(event) => setOrder(event.target.value as Order)}
          aria-label={t('Mg_Sort')}
          className={cn(inputClass, 'w-auto max-w-44')}
        >
          {orders.map((value) => (
            <option key={value} value={value}>
              {t(`Pad_Order_${value}`)}
            </option>
          ))}
        </select>
      </div>
      {shown.length === 0 ? (
        <Empty title={t('Pad_NoMatch')} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
          {shown.map((sound) => {
            const price = sound.price > 0 ? t.count('Coins', sound.price) : t('Sound_Free');
            const heard = player.playing === sound.id;
            return (
              <li
                key={sound.id}
                className={cn(
                  'flex min-w-0 items-stretch rounded-card border border-border-strong bg-surface transition-colors duration-120 hover:border-border-hover',
                  heard && 'border-mint',
                )}
              >
                <button
                  type="button"
                  aria-label={t('Sound_Play', sound.name, price)}
                  disabled={!ready}
                  onClick={() => play(sound)}
                  className="icon-host flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-l-card p-3 text-left hover:bg-hover active:translate-y-px disabled:pointer-events-none disabled:opacity-70"
                >
                  <SoundPicture sound={sound} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{sound.name}</span>
                    <span className="block truncate text-small text-text-muted">
                      {price} · {t('Pad_Seconds', Math.max(1, Math.round(sound.durationMs / 1000)))}
                    </span>
                    {sound.plays > 0 && (
                      <span className="block truncate text-caption text-text-subtle">
                        {t.count('Pad_Plays', sound.plays)}
                      </span>
                    )}
                  </span>
                </button>
                <span className="flex items-center border-l border-border px-2">
                  <IconButton
                    label={t(heard ? 'Snd_Stop' : 'Pad_ListenFirst', sound.name)}
                    aria-pressed={heard}
                    onClick={() => player.toggle(sound.id)}
                    className="border-border aria-pressed:border-mint aria-pressed:text-mint"
                  >
                    <Icon name={heard ? 'pause' : 'headphones'} />
                  </IconButton>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Recent({ plays }: { plays: PadPlay[] }) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-heading font-semibold">{t('Pad_Recent')}</h2>
      {plays.length === 0 ? (
        <p className="text-small text-text-muted">{t('Pad_NoRecent')}</p>
      ) : (
        <ul className="space-y-1">
          {plays.map((play) => {
            const { name, avatarUrl } = person(play.userId);
            return (
              <li key={`${play.userId}${play.at}${play.sound}`}>
                <PersonButton
                  id={play.userId}
                  className="flex min-h-11 w-full items-center gap-2.5 px-1 hover:bg-hover"
                >
                  <Avatar id={play.userId} name={name} url={avatarUrl} className="size-8" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-small font-medium">{play.sound ?? t('Pad_CalledBot')}</span>
                    <span className="block truncate text-caption text-text-subtle">
                      {name}, {format.ago(play.at)}
                    </span>
                  </span>
                  {(!play.played || play.price > 0) && (
                    <span className="shrink-0 text-caption text-text-muted">
                      {play.played ? t.count('Coins', play.price) : t('Pad_Refunded')}
                    </span>
                  )}
                </PersonButton>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Rules({ pad: { rules, coins, callPrice } }: { pad: Pad }) {
  const t = useText();
  const { format } = useServer();
  const lines = [
    rules.mustBeInChannel && t('Pad_RuleChannel'),
    rules.cooldownSeconds > 0 && t('Pad_RuleWait', rules.cooldownSeconds),
    rules.idleMinutes === null ? t('Pad_RuleStays') : t('Pad_RuleIdle', rules.idleMinutes),
    callPrice > 0 && t('Pad_RuleCall', t.count('Coins', callPrice)),
  ].filter((line) => line !== false);
  return (
    <Card className="p-4">
      {coins !== null && (
        <div className="mb-4 flex items-center gap-3 border-b border-border pb-4">
          <Icon name="coin" className="text-c-amber" />
          <span className="flex-1 text-small text-text-muted">{t('Pad_YourCoins')}</span>
          <b className="font-semibold tabular-nums">{format.number(coins)}</b>
        </div>
      )}
      <h2 className="mb-2 text-heading font-semibold">{t('Pad_Rules')}</h2>
      <ul className="space-y-2 text-small text-text-muted">
        {lines.map((line) => (
          <li key={line} className="flex gap-2">
            <Icon name="check" className="mt-0.5 size-4 shrink-0 text-mint" />
            {line}
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <Note>{t('Pad_ListenNote')}</Note>
      </div>
    </Card>
  );
}
