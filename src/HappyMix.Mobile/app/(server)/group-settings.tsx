import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  closeGroup,
  type GroupAbout,
  type GroupPage,
  type GroupPicture,
  removeGroupImage,
  saveGroupAbout,
} from '@/api/generated';
import { frames, type Placement } from '@/components/crop';
import { groupCover, groupImage } from '@/groups/rules';
import { useGroupChange } from '../../src/changes';
import { cropped, type LocalPicture, middle, pickPicture, sendFile } from '../../src/files';
import { LoadedPage } from '../../src/LoadedPage';
import { PictureMover } from '../../src/PictureMover';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import { BackButton, Button, Input, Screen, Section, Sheet, Toggle, Txt, useSource, useToast } from '../../src/ui';

const maxTags = 8;
const builtIn = ['games', 'series', 'films', 'anime'];
const kinds = ['image', 'background'] as const;
type Chosen = { file: LocalPicture; at: Placement } | 'removed';

export default function GroupSettings() {
  const { queries } = useServer();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LoadedPage query={useQuery(queries.group(id))} back={{ pathname: '/group/[id]', params: { id } }}>
      {(group) => <Settings key={group.id} group={group} />}
    </LoadedPage>
  );
}

/** A group's name, tags, pictures and who may ask to join. One button saves it all. */
function Settings({ group }: { group: GroupPage }) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id, groupId: group.id };
  const [edit, setEdit] = useState<Partial<GroupAbout>>({});
  const [pictures, setPictures] = useState<Partial<Record<GroupPicture, Chosen>>>({});
  const saved: GroupAbout = { description: group.description ?? '', tags: group.tags, open: group.open };
  const about = { ...saved, ...edit };
  const changed = JSON.stringify(about) !== JSON.stringify(saved);
  const dirty = changed || kinds.some((kind) => pictures[kind]);
  const discard = () => {
    setEdit({});
    setPictures({});
  };
  const save = useGroupChange({
    send: async () => {
      if (changed) await saveGroupAbout({ path, body: about, throwOnError: true });
      for (const kind of kinds) {
        const picture = pictures[kind];
        if (picture === 'removed') await removeGroupImage({ path: { ...path, picture: kind }, throwOnError: true });
        else if (picture)
          await sendFile(
            `/api/v1/servers/${server.id}/groups/${group.id}/${kind}`,
            await cropped(picture.file, frames[kind], picture.at),
          );
      }
    },
    done: () => t('Plan_Saved'),
    after: discard,
  });
  return (
    <Screen
      footer={
        dirty && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button style={{ flex: 1 }} disabled={save.isPending} onPress={discard}>
              {t('Set_Discard')}
            </Button>
            <Button style={{ flex: 1 }} kind="primary" busy={save.isPending} onPress={() => save.mutate()}>
              {t('Plan_Save')}
            </Button>
          </View>
        )
      }
    >
      <BackButton to={{ pathname: '/group/[id]', params: { id: group.id } }} />
      <Txt size="title">{group.name}</Txt>
      <Section title={t('Set_About')}>
        <Txt size="small" tone="subtle">
          {t('Set_NameHint')}
        </Txt>
        <Input
          label={t('Grp_About')}
          hint={t('Set_AboutHint', 200 - (about.description ?? '').length)}
          value={about.description ?? ''}
          onChangeText={(description) => setEdit({ ...edit, description })}
          maxLength={200}
          multiline
        />
        <TagPicker tags={about.tags} onChange={(tags) => setEdit({ ...edit, tags })} />
      </Section>
      {kinds.map((kind) => (
        <PicturePart
          key={kind}
          kind={kind}
          saved={kind === 'image' ? groupImage(server.id, group) : group.backgroundAt && groupCover(server.id, group)}
          chosen={pictures[kind]}
          onChange={(picture) => setPictures((now) => ({ ...now, [kind]: picture }))}
        />
      ))}
      <Section title={t('Set_Joining')}>
        <Toggle
          label={t('Grp_CanAsk')}
          hint={t('Grp_CanAskHint')}
          value={about.open}
          onChange={(open) => setEdit({ ...edit, open })}
        />
      </Section>
      <Close group={group} />
    </Screen>
  );
}

function TagPicker({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const t = useText();
  const colors = useColors();
  const [text, setText] = useState('');
  const full = tags.length >= maxTags;
  const add = (tag: string) => {
    const clean = tag.trim().replace(/^#/, '').replace(/\s+/g, ' ').toLowerCase();
    if (clean && !tags.includes(clean) && !full) onChange([...tags, clean]);
    setText('');
  };
  return (
    <View style={{ gap: 10 }}>
      <Txt bold>{t('Set_Tags')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[...builtIn, ...tags.filter((tag) => !builtIn.includes(tag))].map((tag) => {
          const on = tags.includes(tag);
          const own = !builtIn.includes(tag);
          return (
            <Pressable
              key={tag}
              accessibilityRole="button"
              accessibilityLabel={own ? t('Set_TagRemove', tag) : undefined}
              accessibilityState={{ selected: on, disabled: !on && full }}
              disabled={!on && full}
              onPress={() => (on ? onChange(tags.filter((item) => item !== tag)) : add(tag))}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                justifyContent: 'center',
                borderRadius: 8,
                borderWidth: 1,
                borderColor: on ? colors.mint : colors.border,
                backgroundColor: on ? colors.mintTint : undefined,
                opacity: !on && full ? 0.45 : 1,
              }}
            >
              <Txt size="small" bold={on}>
                {own ? `${tag} ×` : t(`Tag_${tag}` as TextKey)}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      <Input
        label={t('Set_TagOwn')}
        hint={t('Set_TagsHint', maxTags)}
        value={text}
        onChangeText={setText}
        maxLength={24}
        editable={!full}
        onSubmitEditing={() => add(text)}
      />
      <Button disabled={!text.trim() || full} onPress={() => add(text)}>
        {t('Grp_Add')}
      </Button>
    </View>
  );
}

function PicturePart({
  kind,
  saved,
  chosen,
  onChange,
}: {
  kind: GroupPicture;
  saved: string | null | undefined;
  chosen: Chosen | undefined;
  onChange: (chosen: Chosen | undefined) => void;
}) {
  const t = useText();
  const toast = useToast();
  const source = useSource(chosen ? null : saved);
  const pick = async () => {
    const picked = await pickPicture();
    if (picked === 'notPicture' || picked === 'tooLarge') toast({ text: t('Set_NotPicture'), bad: true });
    else if (picked) onChange({ file: picked.picture, at: middle });
  };
  const has = chosen ? chosen !== 'removed' : !!saved;
  return (
    <Section title={t(kind === 'image' ? 'Set_Main' : 'Set_Background')}>
      <Txt size="small" tone="subtle">
        {t(kind === 'image' ? 'Set_MainHint' : 'Set_BackgroundHint')}
      </Txt>
      {chosen && chosen !== 'removed' ? (
        <PictureMover
          source={{ uri: chosen.file.uri }}
          frame={frames[kind]}
          at={chosen.at}
          onChange={(at) => onChange({ ...chosen, at })}
        />
      ) : (
        source && (
          <Image
            source={source}
            contentFit="cover"
            accessible={false}
            style={{
              width: kind === 'image' ? 160 : '100%',
              aspectRatio: frames[kind].width / frames[kind].height,
              borderRadius: 12,
            }}
          />
        )
      )}
      <Button icon="up" onPress={() => void pick()}>
        {t(has ? 'Set_Another' : 'Set_Choose')}
      </Button>
      {chosen && saved ? (
        <Button onPress={() => onChange(undefined)}>{t('Set_Keep')}</Button>
      ) : (
        has && (
          <Button kind="danger" onPress={() => onChange(saved ? 'removed' : undefined)}>
            {t('Watch_Remove')}
          </Button>
        )
      )}
    </Section>
  );
}

function Close({ group }: { group: GroupPage }) {
  const t = useText();
  const { server } = useServer();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const close = useGroupChange({
    send: async () => {
      const result = await closeGroup({ path: { guildId: server.id, groupId: group.id }, throwOnError: true });
      setOpen(false);
      router.replace('/groups');
      return result;
    },
    done: () => t('Set_DoneClosed', group.name),
  });
  return (
    <Section title={t('Set_Close')}>
      <Txt tone="muted">{t('Set_CloseHint')}</Txt>
      <Button kind="danger" onPress={() => setOpen(true)}>
        {t('Set_CloseAction')}
      </Button>
      <Sheet open={open} close={() => setOpen(false)} title={t('Set_CloseTitle', group.name)}>
        <Txt tone="muted">{t('Set_CloseHint')}</Txt>
        <Input label={t('Set_CloseType', group.name)} value={typed} onChangeText={setTyped} autoCapitalize="none" />
        <Button
          kind="danger"
          busy={close.isPending}
          disabled={typed.trim() !== group.name}
          onPress={() => close.mutate()}
        >
          {t('Set_CloseAction')}
        </Button>
        <Button onPress={() => setOpen(false)}>{t('Cancel')}</Button>
      </Sheet>
    </Section>
  );
}
