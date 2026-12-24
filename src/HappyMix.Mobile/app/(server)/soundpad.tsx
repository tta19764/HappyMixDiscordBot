import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { callSoundpadBot, type PadSound, playSound, type SoundpadPage, sendSoundpadBotAway } from '@/api/generated';
import { arrange, type Order, orders } from '@/soundpad/sounds';
import { useChange } from '../../src/changes';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Button,
  Card,
  Empty,
  Icon,
  Input,
  Loaded,
  PersonRow,
  Picture,
  Rows,
  Screen,
  Section,
  Segments,
  Txt,
} from '../../src/ui';

const parts = [['soundpad'], ['home'], ['navigation']];

/** The server's sounds, played by the bot in a voice channel. */
export default function Soundpad() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.soundpadPage);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Pad_Title')}</Txt>
      <Loaded query={query}>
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
    </Screen>
  );
}

/** Seconds left until the next sound may be played, starting again with every answer of the server. */
function useWait(pad: SoundpadPage) {
  const [wait, setWait] = useState(pad.cooldownLeft);
  useEffect(() => {
    const until = Date.now() + pad.cooldownLeft * 1000;
    setWait(pad.cooldownLeft);
    if (pad.cooldownLeft <= 0) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setWait(left);
      if (left === 0) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [pad]);
  return wait;
}

function Board({ pad }: { pad: SoundpadPage }) {
  const t = useText();
  const { server, format } = useServer();
  const wait = useWait(pad);
  const [text, setText] = useState('');
  const [order, setOrder] = useState<Order>('plays');
  const play = useChange<PadSound>({
    send: (sound) => playSound({ path: { guildId: server.id, soundId: sound.id }, throwOnError: true }),
    done: (sound) => t('Sound_Queued', sound.name),
    parts,
  });
  const shown = arrange(pad.sounds, text, order);
  const ready = pad.step === 'ready' && wait === 0 && !play.isPending;
  return (
    <>
      <Stage pad={pad} wait={wait} />
      {pad.coins !== null && (
        <Txt size="small" tone="muted">
          {`${t('Pad_YourCoins')}: ${format.number(pad.coins)}`}
        </Txt>
      )}
      {pad.sounds.length === 0 ? (
        <Empty title={t('Pad_NoSounds')} body={t(server.administrator ? 'Pad_NoSoundsAdmin' : 'Pad_NoSoundsBody')} />
      ) : (
        <>
          <Input label={t('Pad_Find')} value={text} onChangeText={setText} />
          <Segments
            value={order}
            onChange={setOrder}
            options={orders.map((value) => ({ value, label: t(`Pad_Order_${value}`) }))}
          />
          {shown.length === 0 && <Empty title={t('Pad_NoMatch')} />}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {shown.map((sound) => (
              <Sound
                key={sound.id}
                sound={sound}
                ready={ready}
                playing={pad.playing?.soundId === sound.id}
                onPress={() => play.mutate(sound)}
              />
            ))}
          </View>
        </>
      )}
      {pad.recent.length > 0 && (
        <>
          <Txt size="heading">{t('Pad_Recent')}</Txt>
          <Rows>
            {pad.recent.map((item) => (
              <View key={`${item.userId}${item.at}${item.sound}`} style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
                <PersonRow id={item.userId} note={`${item.sound ?? t('Pad_CalledBot')} · ${format.ago(item.at)}`}>
                  {(!item.played || item.price > 0) && (
                    <Txt size="caption" tone="muted">
                      {item.played ? t.count('Coins', item.price) : t('Pad_Refunded')}
                    </Txt>
                  )}
                </PersonRow>
              </View>
            ))}
          </Rows>
        </>
      )}
      <Rules pad={pad} />
    </>
  );
}

/** Where the bot is, what plays, and the one thing to do next. */
function Stage({ pad, wait }: { pad: SoundpadPage; wait: number }) {
  const t = useText();
  const colors = useColors();
  const { server, person } = useServer();
  const call = useChange({
    send: () => callSoundpadBot({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Pad_Called'),
    parts,
  });
  const leave = useChange({
    send: () => sendSoundpadBotAway({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Pad_Left'),
    parts,
  });
  const next = {
    ready: wait > 0 ? t('Sound_Wait', wait) : t('Pad_Ready'),
    call: t('Sound_CallFirst'),
    joinVoice: t('Sound_JoinVoice'),
    joinBot: t('Sound_JoinBot', pad.channel ?? ''),
    askAdmin: t('Sound_AskAdmin'),
  }[pad.step];
  return (
    <Card style={{ gap: 12, borderColor: pad.playing ? colors.mint : colors.border }}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Icon name={pad.channel ? 'voice' : 'sound'} size={30} color={pad.channel ? colors.mint : colors.subtle} />
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Txt size="heading">
            {pad.playing
              ? t('Sound_Playing', pad.playing.sound)
              : pad.channel
                ? t('Sound_In', pad.channel)
                : t('Pad_NotHere')}
          </Txt>
          <Txt size="small" tone="muted">
            {next}
          </Txt>
        </View>
      </View>
      {pad.queue.length > 0 && (
        <Txt size="small" tone="muted">
          {`${t('Pad_UpNext')}: ${pad.queue.map((item) => `${item.sound} (${person(item.userId).name})`).join(', ')}`}
        </Txt>
      )}
      {pad.step === 'call' && (
        <Button kind="primary" icon="voice" busy={call.isPending} onPress={() => call.mutate()}>
          {pad.callPrice > 0 ? t('Sound_CallFor', t.count('Coins', pad.callPrice)) : t('Sound_Call')}
        </Button>
      )}
      {pad.maySendAway && (
        <Button icon="logout" busy={leave.isPending} onPress={() => leave.mutate()}>
          {t('Pad_SendAway')}
        </Button>
      )}
    </Card>
  );
}

/** A server's own emoji is written as <:name:id>, or <a:name:id> when it moves. */
const emojiId = (text: string) => text.match(/^<a?:\w+:(\d+)>$/)?.[1];

function Sound({
  sound,
  ready,
  playing,
  onPress,
}: {
  sound: PadSound;
  ready: boolean;
  playing: boolean;
  onPress: () => void;
}) {
  const t = useText();
  const colors = useColors();
  const { server } = useServer();
  const price = sound.price > 0 ? t.count('Coins', sound.price) : t('Sound_Free');
  const custom = sound.emoji ? emojiId(sound.emoji) : undefined;
  const url = sound.hasPicture
    ? `/api/v1/servers/${server.id}/soundpad/sounds/${sound.id}/picture`
    : custom && `https://cdn.discordapp.com/emojis/${custom}.webp?size=48`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Sound_Play', sound.name, price)}
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      onPress={onPress}
      style={({ pressed }) => ({
        width: '47%',
        flexGrow: 1,
        minHeight: 68,
        padding: 12,
        gap: 10,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 10,
        borderWidth: 1,
        borderColor: playing ? colors.mint : colors.borderStrong,
        backgroundColor: playing ? colors.mintTint : pressed ? colors.surface2 : colors.surface,
        opacity: ready || playing ? 1 : 0.6,
      })}
    >
      {url ? (
        <Picture id={sound.id} name={sound.name} url={url} size={26} square />
      ) : sound.emoji ? (
        <Txt size="heading">{sound.emoji}</Txt>
      ) : (
        <Icon name="sound" color={colors.subtle} />
      )}
      <View style={{ flex: 1 }}>
        <Txt size="small" bold lines={2}>
          {sound.name}
        </Txt>
        <Txt size="caption" tone="muted">
          {price}
        </Txt>
      </View>
    </Pressable>
  );
}

function Rules({ pad: { rules, callPrice } }: { pad: SoundpadPage }) {
  const t = useText();
  const lines = [
    rules.mustBeInChannel && t('Pad_RuleChannel'),
    rules.cooldownSeconds > 0 && t('Pad_RuleWait', rules.cooldownSeconds),
    rules.idleMinutes === null ? t('Pad_RuleStays') : t('Pad_RuleIdle', rules.idleMinutes),
    callPrice > 0 && t('Pad_RuleCall', t.count('Coins', callPrice)),
  ].filter((line) => line !== false);
  return (
    <Section title={t('Pad_Rules')}>
      {lines.map((line) => (
        <Txt key={line} size="small" tone="muted">
          {line}
        </Txt>
      ))}
    </Section>
  );
}
