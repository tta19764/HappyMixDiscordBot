import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addSound,
  deleteSound,
  type ServerEmoji,
  type Sound,
  type SoundList,
  saveSound,
  testVoice,
  type VoiceCheck,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { Confirm, Toggle } from '@/groups/parts';
import { SoundPicture } from '@/home/SoundpadBlock';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { BackLink, Empty, Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { usePlayer } from '@/soundpad/usePlayer';
import { CutEditor } from './CutEditor';
import { cutFields } from './cut';
import { EmojiPicker } from './EmojiPicker';

const refresh = [['settings'], ['home']];

export function SoundsPage() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.sounds);
  return (
    <>
      <BackLink href={`/app/servers/${server.id}/settings`}>{t('Cfg_Title')}</BackLink>
      <Loaded query={query}>{(data) => <Sounds data={data} />}</Loaded>
    </>
  );
}

function Sounds({ data }: { data: SoundList }) {
  const t = useText();
  // The sheet keeps its sound while it slides away.
  const [sheet, setSheet] = useState<{ open: boolean; sound?: Sound; key: number }>({ open: false, key: 0 });
  const open = (sound?: Sound) => setSheet(({ key }) => ({ open: true, sound, key: key + 1 }));
  const player = usePlayer();
  const full = data.sounds.length >= data.most;
  return (
    <>
      <header className="mt-2 mb-5 flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Snd_Title')}</h1>
          <p className="mt-1 text-text-muted">{t('Snd_Lead', data.sounds.length, data.most)}</p>
        </div>
        <Button variant="primary" onClick={() => open()} disabled={full || !data.canAdd}>
          <Icon name="plus" />
          {t('Snd_Add')}
        </Button>
      </header>
      {!data.canAdd && (
        <Card role="status" className="mb-4 border-warn p-4">
          {t('Snd_NoConverter')}
        </Card>
      )}
      <div className="space-y-4">
        {data.sounds.length === 0 ? (
          <Empty title={t('Snd_Empty')} body={t('Snd_EmptyBody')} />
        ) : (
          <ul className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.sounds.map((sound) => (
              <li key={sound.id} className="flex min-w-0">
                <SoundCard
                  sound={sound}
                  playing={player.playing === sound.id}
                  play={() => player.toggle(sound.id)}
                  edit={() => open(sound)}
                />
              </li>
            ))}
          </ul>
        )}
        <VoiceTest channel={data.channel} />
      </div>
      <SoundSheet
        key={sheet.key}
        sound={sheet.sound}
        open={sheet.open}
        close={() => setSheet((before) => ({ ...before, open: false }))}
        maxSeconds={data.maxSeconds}
        emojis={data.emojis}
      />
    </>
  );
}

function SoundCard({
  sound,
  playing,
  play,
  edit,
}: {
  sound: Sound;
  playing: boolean;
  play: () => void;
  edit: () => void;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card className="page-in flex w-full min-w-0 items-center gap-3 p-3">
      <span className={cn('flex size-10 shrink-0 items-center justify-center', !sound.enabled && 'opacity-45')}>
        <SoundPicture sound={sound} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <span className="truncate font-medium">{sound.name}</span>
          {!sound.enabled && <Badge>{t('Snd_Off')}</Badge>}
        </p>
        <p className="truncate text-small text-text-muted">
          {sound.price ? t.count('Coins', sound.price) : t('Snd_Free')} ·{' '}
          {t('Snd_Seconds', format.number(sound.durationMs / 1000, 1))}
        </p>
        <p className="truncate text-caption text-text-subtle">{t.count('Pad_Plays', sound.plays)}</p>
      </div>
      <IconButton label={t(playing ? 'Snd_Stop' : 'Snd_Listen', sound.name)} onClick={play}>
        <Icon name={playing ? 'pause' : 'play'} />
      </IconButton>
      <IconButton label={t('Snd_Edit', sound.name)} onClick={edit}>
        <Icon name="pencil" />
      </IconButton>
    </Card>
  );
}

function SoundSheet({
  sound,
  open,
  close,
  maxSeconds,
  emojis,
}: {
  sound?: Sound;
  open: boolean;
  close: () => void;
  maxSeconds: number;
  emojis: ServerEmoji[];
}) {
  const t = useText();
  const { server } = useServer();
  const [name, setName] = useState(sound?.name ?? '');
  const [price, setPrice] = useState(String(sound?.price ?? 10));
  const [volume, setVolume] = useState(sound?.volume ?? 100);
  const [emoji, setEmoji] = useState(sound?.emoji ?? '');
  const [enabled, setEnabled] = useState(sound?.enabled ?? true);
  const [file, setFile] = useState<File>();
  const [picture, setPicture] = useState<File>();
  const [removePicture, setRemovePicture] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cutting, setCutting] = useState(false);
  const [cut, setCut] = useState<ReturnType<typeof cutFields>>();
  const priceOk = /^\d{1,6}$/.test(price) && Number(price) <= 100_000;
  const fields = {
    Name: name.trim() || undefined,
    Price: Number(price),
    Volume: volume,
    Emoji: emoji || undefined,
    Picture: picture,
    ...cut,
  };
  const save = useChange({
    send: () =>
      sound
        ? saveSound({
            path: { guildId: server.id, soundId: sound.id },
            body: { ...fields, Enabled: enabled, RemovePicture: removePicture },
            throwOnError: true,
          })
        : addSound({ path: { guildId: server.id }, body: { ...fields, File: file }, throwOnError: true }),
    done: () => (sound ? t('Plan_Saved') : t('Snd_Added')),
    after: close,
    refresh,
  });
  const remove = useChange({
    send: () => deleteSound({ path: { guildId: server.id, soundId: sound?.id ?? '' }, throwOnError: true }),
    done: () => t('Snd_Deleted', sound?.name ?? ''),
    after: close,
    refresh,
  });
  if (deleting && sound)
    return (
      <Confirm
        open={open}
        close={() => setDeleting(false)}
        title={t('Snd_DeleteAsk', sound.name)}
        action={t('Snd_Delete')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      >
        <p>{t('Snd_DeleteBody')}</p>
      </Confirm>
    );
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={sound ? t('Snd_Edit', sound.name) : t('Snd_Add')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="sound-form"
            variant="primary"
            className="flex-1"
            disabled={save.isPending || !priceOk || (sound ? !name.trim() : !file)}
          >
            {save.isPending ? t('Snd_Saving') : sound ? t('Plan_Save') : t('Snd_AddShort')}
          </Button>
          {sound && (
            <Button onClick={() => setDeleting(true)} className="text-danger">
              {t('Snd_Delete')}
            </Button>
          )}
        </div>
      }
    >
      <form
        id="sound-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {!sound && (
          <FilePick
            label={t('Snd_File')}
            hint={t('Snd_FileHint', maxSeconds)}
            accept="audio/*,video/*,.ogg,.mp3,.wav,.m4a,.webm,.mp4,.mov"
            most={8}
            file={file}
            onChange={(next) => {
              setFile(next);
              if (next && !name) setName(next.name.replace(/\.[^.]+$/, '').slice(0, 40));
            }}
          />
        )}
        {file && (
          <CutEditor
            source={file}
            most={maxSeconds}
            onChange={(part, length) => setCut(part && cutFields(part, length))}
          />
        )}
        <Field label={t('Snd_Name')}>
          <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} className={inputClass} />
        </Field>
        <Field
          label={t('Snd_Price')}
          hint={priceOk ? t('Snd_PriceHint') : <span className="text-danger">{t('Cfg_WrongNumber', 0, 100_000)}</span>}
        >
          <input
            inputMode="numeric"
            value={price}
            aria-invalid={!priceOk}
            onChange={(event) => setPrice(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t('Snd_Volume', volume)} hint={t('Snd_VolumeHint')}>
          <input
            type="range"
            min={10}
            max={200}
            step={5}
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            className="h-10 w-full accent-brand"
          />
        </Field>
        {sound &&
          (cutting ? (
            <CutEditor
              source={`/api/v1/servers/${server.id}/soundpad/sounds/${sound.id}/audio`}
              most={maxSeconds}
              onChange={(part, length) => setCut(part && cutFields(part, length))}
            />
          ) : (
            <Button className="w-full" onClick={() => setCutting(true)}>
              <Icon name="cut" />
              {t('Snd_CutOpen')}
            </Button>
          ))}
        <EmojiPicker value={emoji} onChange={setEmoji} own={emojis} />
        <FilePick
          label={t('Snd_Picture')}
          hint={t('Snd_PictureHint')}
          accept="image/png,image/jpeg,image/gif,image/webp"
          most={1}
          file={picture}
          onChange={(next) => {
            setPicture(next);
            setRemovePicture(false);
          }}
        />
        {sound?.hasPicture && !picture && (
          <Toggle label={t('Snd_PictureKeep')} checked={!removePicture} onChange={(keep) => setRemovePicture(!keep)} />
        )}
        {sound && <Toggle label={t('Snd_On')} hint={t('Snd_OnHint')} checked={enabled} onChange={setEnabled} />}
      </form>
    </Sheet>
  );
}

/** Choose a file or drop one here. */
function FilePick({
  label,
  hint,
  accept,
  most,
  file,
  onChange,
}: {
  label: string;
  hint: string;
  accept: string;
  /** In MB. */
  most: number;
  file: File | undefined;
  onChange: (file: File | undefined) => void;
}) {
  const t = useText();
  const [over, setOver] = useState(false);
  const [tooBig, setTooBig] = useState(false);
  const pick = (next: File | undefined) => {
    if (!next) return;
    const big = next.size > most * 1024 * 1024;
    setTooBig(big);
    onChange(big ? undefined : next);
  };
  return (
    <div>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          pick(event.dataTransfer.files[0]);
        }}
        className={cn(
          'icon-host flex min-h-16 cursor-pointer items-center gap-3 rounded-card border border-dashed border-border-strong bg-sunken px-4 py-3 transition-colors duration-120 hover:border-border-hover has-focus-visible:outline-2 has-focus-visible:outline-brand',
          over && 'border-brand bg-hover',
        )}
      >
        <Icon name={file ? 'check' : 'up'} className={cn(file && 'text-mint')} />
        <span className="min-w-0 flex-1">
          <span className="block text-small font-medium">{label}</span>
          <span className="block truncate text-caption text-text-subtle">{file?.name ?? hint}</span>
        </span>
        <input
          type="file"
          accept={accept}
          aria-label={label}
          className="sr-only"
          onChange={(event) => pick(event.target.files?.[0])}
        />
      </label>
      {tooBig && (
        <p role="alert" className="mt-1 text-small text-danger">
          {t('Snd_TooBig', most)}
        </p>
      )}
    </div>
  );
}

function VoiceTest({ channel }: { channel: string | null }) {
  const t = useText();
  const { server } = useServer();
  const test = useMutation({
    mutationFn: async () => (await testVoice({ path: { guildId: server.id }, throwOnError: true })).data,
  });
  const nameOf = ({ name }: VoiceCheck) =>
    name === 'join' ? t('Snd_CheckJoin') : name === 'play' ? t('Snd_CheckPlay') : t('Snd_CheckLibrary', name);
  return (
    <Card className="p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-heading font-semibold">{t('Snd_Test')}</h2>
          <p className="mt-1 text-small text-text-muted">{t('Snd_TestLead')}</p>
          {channel && <p className="text-small text-text-subtle">{t('Snd_InChannel', channel)}</p>}
        </div>
        <Button onClick={() => test.mutate()} disabled={test.isPending}>
          <Icon name="sound" />
          {t(test.isPending ? 'Snd_Testing' : 'Snd_TestStart')}
        </Button>
      </div>
      <div role="status">
        {test.isError && <p className="mt-3 text-danger">{test.error.message || t('Error_Save')}</p>}
        {test.data && (
          <ul className="page-in mt-3 divide-y divide-border border-border border-t">
            {test.data.map((check) => (
              <li key={check.name} className="flex items-center gap-3 py-2.5">
                <Icon name={check.ok ? 'check' : 'close'} className={check.ok ? 'text-mint' : 'text-danger'} />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-medium">{nameOf(check)}</span>
                  {check.detail && <span className="block text-small text-text-subtle">{check.detail}</span>}
                </span>
                <span className="text-small text-text-muted">{t(check.ok ? 'Snd_CheckOk' : 'Snd_CheckBad')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
