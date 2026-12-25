import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { type BackgroundsPage, removeBackground, renameBackground, type ServerBackground } from '@/api/generated';
import { sceneSrc } from '@/people/card';
import { useChange } from '../changes';
import { type LocalFile, pickPicture, sendFile } from '../files';
import { Covering } from '../profile/CardHead';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Confirm, Input, Loaded, Section, Sheet, Txt, useToast } from '../ui';

const parts = [['backgrounds'], ['cards'], ['members', 'all']];
const maxName = 40;

/** Backgrounds that everyone here can put on their profile. */
export function Backgrounds() {
  const t = useText();
  const { queries } = useServer();
  return (
    <Section title={t('Bg_Title')}>
      <Txt size="small" tone="subtle">
        {t('Bg_Hint')}
      </Txt>
      <Loaded query={useQuery(queries.backgrounds)}>{(page) => <Own page={page} />}</Loaded>
    </Section>
  );
}

function Own({ page }: { page: BackgroundsPage }) {
  const t = useText();
  const toast = useToast();
  const colors = useColors();
  const { server } = useServer();
  const [editing, setEditing] = useState<ServerBackground>();
  const add = useChange<LocalFile>({
    parts,
    send: (file) => {
      const name =
        file.name
          ?.replace(/\.[^.]+$/, '')
          .slice(0, maxName)
          .trim() || t('Set_Background');
      return sendFile(`/api/v1/servers/${server.id}/backgrounds?name=${encodeURIComponent(name)}`, file, 'POST');
    },
    done: () => t('Bg_Added'),
  });
  const pick = async () => {
    const picked = await pickPicture({ moving: true, megabytes: page.megabytes });
    if (typeof picked === 'string')
      toast({ text: picked === 'tooLarge' ? t('Card_TooLarge', page.megabytes) : t('Set_NotPicture'), bad: true });
    else if (picked) add.mutate(picked.picture);
  };
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {page.own.map((item) => (
          <View key={item.id} style={{ flexBasis: '45%', flexGrow: 1, gap: 6 }}>
            <View style={{ aspectRatio: 2, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface2 }}>
              <Covering src={sceneSrc(server.id, item.id)} />
            </View>
            <Button icon="pencil" onPress={() => setEditing(item)}>
              {item.name}
            </Button>
          </View>
        ))}
      </View>
      <Button icon="plus" busy={add.isPending} disabled={page.own.length >= page.max} onPress={() => void pick()}>
        {t('Bg_Add')}
      </Button>
      <Txt size="small" tone="subtle">
        {`${page.own.length} / ${page.max}`}
      </Txt>
      {editing && <Edit key={editing.id} item={editing} close={() => setEditing(undefined)} />}
    </>
  );
}

function Edit({ item, close }: { item: ServerBackground; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [name, setName] = useState(item.name);
  const [asking, setAsking] = useState(false);
  const path = { guildId: server.id, id: item.id };
  const send = (next: string) => renameBackground({ path, body: { name: next }, throwOnError: true });
  const rename = useChange<string>({
    parts,
    send,
    done: () => t('Bg_Renamed'),
    undo: () => () => send(item.name),
    after: close,
  });
  const remove = useChange({
    parts,
    send: () => removeBackground({ path, throwOnError: true }),
    done: () => t('Bg_Removed'),
    after: close,
  });
  if (asking)
    return (
      <Confirm
        open
        close={() => setAsking(false)}
        title={t('Bg_RemoveAsk', item.name)}
        body={t('Bg_RemoveBody')}
        action={t('Watch_Remove')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    );
  return (
    <Sheet open close={close} title={item.name}>
      <Input label={t('Bg_NameOf', item.name)} value={name} onChangeText={setName} maxLength={maxName} />
      <Button
        kind="primary"
        busy={rename.isPending}
        disabled={!name.trim() || name.trim() === item.name}
        onPress={() => rename.mutate(name.trim())}
      >
        {t('Plan_Save')}
      </Button>
      <Button kind="danger" icon="bin" onPress={() => setAsking(true)}>
        {t('Bg_Remove', item.name)}
      </Button>
    </Sheet>
  );
}
