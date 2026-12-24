import { useMutation, useQuery } from '@tanstack/react-query';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { deleteSound, type ServerEmoji, type Sound, type SoundList, testVoice, type VoiceCheck } from '@/api/generated';
import { cutFields } from '@/settings/cut';
import { useChange } from '../../src/changes';
import { type LocalFile, megabyte, pickFile, pickPicture, sendForm } from '../../src/files';
import { SoundPicture } from '../../src/SoundPicture';
import { useServer, useText } from '../../src/server';
import { CutEditor } from '../../src/settings/CutEditor';
import { EmojiPicker } from '../../src/settings/EmojiPicker';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Button,
  Confirm,
  Empty,
  Icon,
  IconButton,
  Input,
  Loaded,
  Rows,
  Screen,
  Section,
  Sheet,
  Stepper,
  Toggle,
  Txt,
  useSource,
  useToast,
} from '../../src/ui';

const parts = [['settings'], ['home'], ['soundpad']];
const audioOf = (server: string, sound: string) => `/api/v1/servers/${server}/soundpad/sounds/${sound}/audio`;

/** The sounds of the soundpad, for administrators. */
export default function Sounds() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.sounds);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/settings" />
      <Txt size="title">{t('Snd_Title')}</Txt>
      <Loaded query={query}>{(data) => <List data={data} />}</Loaded>
    </Screen>
  );
}

function List({ data }: { data: SoundList }) {
  const t = useText();
  const { format } = useServer();
  const [open, setOpen] = useState<Sound | 'new'>();
  const [heard, setHeard] = useState<Sound>();
  return (
    <>
      <Txt tone="muted">{t('Snd_Lead', data.sounds.length, data.most)}</Txt>
      <Button
        icon="plus"
        kind="primary"
        disabled={data.sounds.length >= data.most || !data.canAdd}
        onPress={() => setOpen('new')}
      >
        {t('Snd_Add')}
      </Button>
      {!data.canAdd && <Txt tone="warn">{t('Snd_NoConverter')}</Txt>}
      {data.sounds.length === 0 ? (
        <Empty title={t('Snd_Empty')} body={t('Snd_EmptyBody')} />
      ) : (
        <Rows>
          {data.sounds.map((sound) => (
            <View key={sound.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
              <View style={{ width: 32, alignItems: 'center', opacity: sound.enabled ? 1 : 0.45 }}>
                <SoundPicture sound={sound} />
              </View>
              <Pressable accessibilityRole="button" onPress={() => setOpen(sound)} style={{ flex: 1 }}>
                <Txt bold>{sound.name}</Txt>
                <Txt size="small" tone="muted">
                  {[
                    sound.price ? t.count('Coins', sound.price) : t('Snd_Free'),
                    t('Snd_Seconds', format.number(sound.durationMs / 1000, 1)),
                    t.count('Pad_Plays', sound.plays),
                  ].join(' · ')}
                </Txt>
                {!sound.enabled && <Badge>{t('Snd_Off')}</Badge>}
              </Pressable>
              {heard?.id === sound.id ? (
                <Heard key={sound.id} sound={sound} stop={() => setHeard(undefined)} />
              ) : (
                <IconButton icon="play" label={t('Snd_Listen', sound.name)} onPress={() => setHeard(sound)} />
              )}
              <IconButton icon="pencil" label={t('Snd_Edit', sound.name)} onPress={() => setOpen(sound)} />
            </View>
          ))}
        </Rows>
      )}
      <VoiceTest channel={data.channel} />
      {open && (
        <Editor
          key={open === 'new' ? open : open.id}
          sound={open === 'new' ? undefined : open}
          close={() => setOpen(undefined)}
          maxSeconds={data.maxSeconds}
          emojis={data.emojis}
        />
      )}
    </>
  );
}

/** Plays a sound on the phone, once. */
function Heard({ sound, stop }: { sound: Sound; stop: () => void }) {
  const t = useText();
  const { server } = useServer();
  const player = useAudioPlayer(useSource(audioOf(server.id, sound.id)) ?? null);
  const { didJustFinish, error } = useAudioPlayerStatus(player);
  useEffect(() => player.play(), [player]);
  useEffect(() => {
    if (didJustFinish || error) stop();
  }, [didJustFinish, error, stop]);
  return <IconButton icon="pause" label={t('Snd_Stop', sound.name)} onPress={stop} />;
}

function Editor({
  sound,
  close,
  maxSeconds,
  emojis,
}: {
  sound?: Sound;
  close: () => void;
  maxSeconds: number;
  emojis: ServerEmoji[];
}) {
  const t = useText();
  const toast = useToast();
  const { server } = useServer();
  const [name, setName] = useState(sound?.name ?? '');
  const [price, setPrice] = useState(String(sound?.price ?? 10));
  const [volume, setVolume] = useState(sound?.volume ?? 100);
  const [emoji, setEmoji] = useState(sound?.emoji ?? '');
  const [enabled, setEnabled] = useState(sound?.enabled ?? true);
  const [file, setFile] = useState<LocalFile>();
  const [picture, setPicture] = useState<LocalFile>();
  const [keepPicture, setKeepPicture] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [cutting, setCutting] = useState(false);
  const [cut, setCut] = useState<ReturnType<typeof cutFields>>();
  const savedAudio = useSource(sound && audioOf(server.id, sound.id));
  const priceOk = /^\d{1,6}$/.test(price) && Number(price) <= 100_000;
  const save = useChange({
    parts,
    send: () => {
      const fields = {
        Name: name.trim() || undefined,
        Price: Number(price),
        Volume: volume,
        Emoji: emoji || undefined,
        Picture: picture,
        ...cut,
      };
      const path = `/api/v1/servers/${server.id}/settings/soundpad/sounds`;
      return sound
        ? sendForm(`${path}/${sound.id}`, { ...fields, Enabled: enabled, RemovePicture: !keepPicture }, 'PUT')
        : sendForm(path, { ...fields, File: file }, 'POST');
    },
    done: () => t(sound ? 'Plan_Saved' : 'Snd_Added'),
    after: close,
  });
  const remove = useChange({
    parts,
    send: () => deleteSound({ path: { guildId: server.id, soundId: sound?.id ?? '' }, throwOnError: true }),
    done: () => t('Snd_Deleted', sound?.name ?? ''),
    after: close,
  });
  if (deleting && sound)
    return (
      <Confirm
        open
        close={() => setDeleting(false)}
        title={t('Snd_DeleteAsk', sound.name)}
        body={t('Snd_DeleteBody')}
        action={t('Snd_Delete')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    );
  const pickSound = async () => {
    const next = await pickFile(['audio/*', 'video/*', 'application/ogg']);
    if (!next) return;
    if ((next.size ?? 0) > 8 * megabyte) return toast({ text: t('Snd_TooBig', 8), bad: true });
    setCut(undefined);
    setFile(next);
    if (!name) setName((next.name ?? '').replace(/\.[^.]+$/, '').slice(0, 40));
  };
  const pickImage = async () => {
    const next = await pickPicture({ moving: true, megabytes: 1, most: 512 });
    if (typeof next === 'string')
      toast({ text: next === 'tooLarge' ? t('Snd_TooBig', 1) : t('Set_NotPicture'), bad: true });
    else if (next) {
      setPicture(next.picture);
      setKeepPicture(true);
    }
  };
  return (
    <Sheet open close={close} title={sound ? t('Snd_Edit', sound.name) : t('Snd_Add')}>
      {!sound && (
        <>
          <Button icon={file ? 'check' : 'up'} onPress={() => void pickSound()}>
            {file?.name ?? t('Snd_File')}
          </Button>
          <Txt size="caption" tone="subtle">
            {t('Snd_FileHint', maxSeconds)}
          </Txt>
        </>
      )}
      {file && (
        <CutEditor
          key={file.uri}
          source={file.uri}
          most={maxSeconds}
          onChange={(part, length) => setCut(part && cutFields(part, length))}
        />
      )}
      <Input label={t('Snd_Name')} value={name} onChangeText={setName} maxLength={40} />
      <Input
        label={t('Snd_Price')}
        hint={priceOk ? t('Snd_PriceHint') : t('Cfg_WrongNumber', 0, 100_000)}
        value={price}
        onChangeText={setPrice}
        inputMode="numeric"
      />
      <Stepper
        label={t('Snd_Volume', volume)}
        shown={String(volume)}
        less={volume > 10 ? () => setVolume(volume - 10) : undefined}
        more={volume < 200 ? () => setVolume(volume + 10) : undefined}
      />
      <Txt size="caption" tone="subtle">
        {t('Snd_VolumeHint')}
      </Txt>
      {sound &&
        savedAudio &&
        (cutting ? (
          <CutEditor
            saved
            source={savedAudio}
            most={maxSeconds}
            onChange={(part, length) => setCut(part && cutFields(part, length))}
          />
        ) : (
          <Button icon="cut" onPress={() => setCutting(true)}>
            {t('Snd_CutOpen')}
          </Button>
        ))}
      <EmojiPicker value={emoji} onChange={setEmoji} own={emojis} />
      <Button icon={picture ? 'check' : 'picture'} onPress={() => void pickImage()}>
        {t('Snd_Picture')}
      </Button>
      <Txt size="caption" tone="subtle">
        {t('Snd_PictureHint')}
      </Txt>
      {sound?.hasPicture && !picture && (
        <Toggle label={t('Snd_PictureKeep')} value={keepPicture} onChange={setKeepPicture} />
      )}
      {sound && <Toggle label={t('Snd_On')} hint={t('Snd_OnHint')} value={enabled} onChange={setEnabled} />}
      <Button
        kind="primary"
        busy={save.isPending}
        disabled={!priceOk || (sound ? !name.trim() : !file)}
        onPress={() => save.mutate()}
      >
        {t(sound ? 'Plan_Save' : 'Snd_AddShort')}
      </Button>
      {sound && (
        <Button kind="danger" icon="bin" onPress={() => setDeleting(true)}>
          {t('Snd_Delete')}
        </Button>
      )}
    </Sheet>
  );
}

function VoiceTest({ channel }: { channel: string | null }) {
  const t = useText();
  const colors = useColors();
  const { server } = useServer();
  const test = useMutation({
    mutationFn: async () => (await testVoice({ path: { guildId: server.id }, throwOnError: true })).data,
  });
  const nameOf = ({ name }: VoiceCheck) =>
    name === 'join' ? t('Snd_CheckJoin') : name === 'play' ? t('Snd_CheckPlay') : t('Snd_CheckLibrary', name);
  return (
    <Section title={t('Snd_Test')}>
      <Txt size="small" tone="muted">
        {t('Snd_TestLead')}
      </Txt>
      {channel && (
        <Txt size="small" tone="subtle">
          {t('Snd_InChannel', channel)}
        </Txt>
      )}
      <Button icon="sound" busy={test.isPending} onPress={() => test.mutate()}>
        {t(test.isPending ? 'Snd_Testing' : 'Snd_TestStart')}
      </Button>
      {test.isError && <Txt tone="danger">{test.error.message || t('Error_Save')}</Txt>}
      {test.data?.map((check) => (
        <View key={check.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name={check.ok ? 'check' : 'close'} color={check.ok ? colors.mint : colors.danger} />
          <View style={{ flex: 1 }}>
            <Txt>{nameOf(check)}</Txt>
            {check.detail && (
              <Txt size="small" tone="subtle">
                {check.detail}
              </Txt>
            )}
          </View>
          <Txt size="small" tone="muted">
            {t(check.ok ? 'Snd_CheckOk' : 'Snd_CheckBad')}
          </Txt>
        </View>
      ))}
    </Section>
  );
}
