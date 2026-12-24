import { type AudioSource, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { firstPart, type Grip, movePart, type Part } from '@/settings/cut';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Stepper, Txt } from '../ui';

/** The part of a sound to keep. The phone can't draw the sound itself, so the edges move in steps and one listens. */
export function CutEditor({
  source,
  saved,
  most,
  onChange,
}: {
  source: AudioSource;
  /** The sound is on the server already, so its reading can only fail there. */
  saved?: boolean;
  /** The longest part, in seconds. */
  most: number;
  onChange: (part: Part | undefined, length: number) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const player = useAudioPlayer(source, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [part, setPart] = useState<Part>();
  const [failed, setFailed] = useState(false);
  // The player tells about an error once, and its next news has none.
  useEffect(() => {
    const watch = player.addListener('playbackStatusUpdate', ({ error }) => error && setFailed(true));
    return () => watch.remove();
  }, [player]);
  const changed = useRef(onChange);
  changed.current = onChange;
  const length = Number.isFinite(status.duration) ? status.duration : 0;
  useEffect(() => {
    if (length <= 0) return;
    const first = firstPart(length, most);
    setPart(first);
    changed.current(first, length);
  }, [length, most]);
  const end = part?.end ?? 0;
  useEffect(() => {
    if (status.playing && status.currentTime >= end) player.pause();
  }, [status.playing, status.currentTime, end, player]);
  if (!part)
    return (
      <Txt size="small" tone="muted">
        {failed || status.error ? t(saved ? 'Snd_CutUnknown' : 'Snd_CutNoPreview', most) : t('Loading')}
      </Txt>
    );
  const move = (grip: Grip, by: number) => {
    const next = movePart(part, grip, by, length, most);
    if (next.start === part.start && next.end === part.end) return undefined;
    return () => {
      player.pause();
      setPart(next);
      onChange(next, length);
    };
  };
  const listen = () => {
    if (status.playing) return player.pause();
    void player.seekTo(part.start).then(() => player.play());
  };
  return (
    <View style={{ gap: 10 }}>
      <Txt bold>{t('Snd_Cut')}</Txt>
      <Txt size="small" tone="muted">
        {t(
          'Snd_CutTimes',
          format.number(part.start, 1),
          format.number(part.end, 1),
          format.number(part.end - part.start, 1),
        )}
      </Txt>
      <View style={{ height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: colors.surface2 }}>
        <View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${(part.start / length) * 100}%`,
            width: `${((part.end - part.start) / length) * 100}%`,
            backgroundColor: colors.mint,
          }}
        />
        {status.playing && (
          <View
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: 3,
              left: `${(status.currentTime / length) * 100}%`,
              backgroundColor: colors.text,
            }}
          />
        )}
      </View>
      {(['start', 'end'] as const).map((grip) => (
        <View key={grip} style={{ gap: 6 }}>
          <Stepper
            label={t(grip === 'start' ? 'Snd_CutStart' : 'Snd_CutEnd')}
            shown={format.number(part[grip], 1)}
            less={move(grip, -0.1)}
            more={move(grip, 0.1)}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[-1, 1].map((by) => {
              const press = move(grip, by);
              return (
                <Button key={by} style={{ flex: 1 }} disabled={!press} onPress={() => press?.()}>
                  {t('Snd_Seconds', format.signed(by))}
                </Button>
              );
            })}
          </View>
        </View>
      ))}
      <Button icon={status.playing ? 'pause' : 'play'} onPress={listen}>
        {t(status.playing ? 'Snd_CutStop' : 'Snd_CutListen')}
      </Button>
    </View>
  );
}
