import { useQuery } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';
import { callSoundpadBot, type HomeSound, type HomeSoundpad, playSound } from '@/api/generated';
import { useChange } from '../changes';
import { SoundPicture } from '../SoundPicture';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Card, Icon, Txt } from '../ui';
import { useWait } from '../useWait';
import { Section } from './Section';

const parts = [['home', 'soundpad'], ['home', 'yours'], ['home', 'voice'], ['navigation'], ['soundpad']];

/** The most played sounds, played through the bot in the member's voice channel. */
export function SoundpadBlock() {
  const { queries } = useServer();
  return (
    <Section<HomeSoundpad>
      title="Block_soundpad"
      link={['Sound_All', '/soundpad']}
      query={useQuery(queries.homeSoundpad)}
      isEmpty={(data) => data.sounds.length === 0}
    >
      {(data) => <Pad data={data} />}
    </Section>
  );
}

function Pad({ data }: { data: HomeSoundpad }) {
  const t = useText();
  const colors = useColors();
  const { server } = useServer();
  const wait = useWait(data);
  const play = useChange<HomeSound>({
    send: (sound) => playSound({ path: { guildId: server.id, soundId: sound.id }, throwOnError: true }),
    done: (sound) => t('Sound_Queued', sound.name),
    parts,
  });
  const call = useChange({
    send: () => callSoundpadBot({ path: { guildId: server.id }, throwOnError: true }),
    done: (_, { data: { channel } }) => t('Sound_Joined', channel),
    parts,
  });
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
  const blocked = !ready || wait > 0 || play.isPending;
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Icon name="sound" size={18} color={ready ? colors.mint : colors.subtle} />
        <Txt size="small" tone="muted" style={{ flex: 1 }}>
          {hint[data.step]}
        </Txt>
      </View>
      {data.step === 'call' && (
        <Button kind="primary" busy={call.isPending} onPress={() => call.mutate()}>
          {data.callPrice > 0 ? t('Sound_CallFor', t.count('Coins', data.callPrice)) : t('Sound_Call')}
        </Button>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {data.sounds.map((sound) => {
          const now = data.playingId === sound.id;
          const price = sound.price > 0 ? t.count('Coins', sound.price) : t('Sound_Free');
          return (
            <Pressable
              key={sound.id}
              accessibilityRole="button"
              accessibilityLabel={t('Sound_Play', sound.name, price)}
              accessibilityState={{ disabled: blocked }}
              disabled={blocked}
              onPress={() => play.mutate(sound)}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: '45%',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                minHeight: 52,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: now ? colors.mint : colors.border,
                backgroundColor: now ? colors.mintTint : pressed ? colors.surface : colors.surface2,
                opacity: blocked && !now ? 0.5 : 1,
              })}
            >
              <SoundPicture sound={sound} size={26} />
              <View style={{ flex: 1 }}>
                <Txt size="small" bold lines={1}>
                  {sound.name}
                </Txt>
                <Txt size="caption" tone={now ? 'mint' : 'muted'} lines={1}>
                  {now ? t('Sound_Now') : price}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
