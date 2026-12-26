import { useQuery } from '@tanstack/react-query';
import { Directory } from 'expo-file-system';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  addModNote,
  addMods,
  getModFile,
  type ModRow,
  type ModsPage,
  orderMods,
  removeMod,
  removeModNote,
  setModCollection,
  setMyMods,
  voteMod,
} from '@/api/generated';
import {
  addedText,
  authorPage,
  compared,
  everything,
  idsInFile,
  inOrder,
  isFiltered,
  type ModFilter,
  makeCollection,
  modParts,
  moved,
  readiness,
  shownMods,
  shows,
  sizeText,
  totalSize,
  withOwned,
  withoutMod,
  withVote,
  workshop,
} from '@/features/barotrauma/mods';
import { useChange } from '../../changes';
import { pickFile, textOf } from '../../files';
import { Choice, Select } from '../../pickers';
import { visit } from '../../pictures';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import {
  type Action,
  Avatars,
  Badge,
  Button,
  Card,
  Confirm,
  Empty,
  Icon,
  IconButton,
  Input,
  Loaded,
  Menu,
  PersonRow,
  Segments,
  Sheet,
  Txt,
  useToast,
} from '../../ui';

/** The mods everyone should have, in load order, and who still misses which. */
export function Mods() {
  const { queries } = useServer();
  const [group, setGroup] = useState<string>();
  const query = useQuery(queries.mods(group));
  return <Loaded query={query}>{(page) => <List key={group} page={page} group={group} onGroup={setGroup} />}</Loaded>;
}

function useMods(group: string | undefined) {
  const { server, queries } = useServer();
  return { path: { guildId: server.id }, query: { groupId: group }, list: queries.mods(group) };
}

type Owned = { have: string[]; haveNot: string[] };

function List({
  page,
  group,
  onGroup,
}: {
  page: ModsPage;
  group: string | undefined;
  onGroup: (id: string | undefined) => void;
}) {
  const t = useText();
  const { person, format } = useServer();
  const { path, query, list } = useMods(group);
  const [filter, setFilter] = useState<ModFilter>(everything);
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState(false);
  const mods = shownMods(page, filter);
  const filtered = isFiltered(filter);
  const ids = page.mods.map(({ id }) => id);
  const mine = page.mods.filter(({ owners }) => owners.includes(page.me)).length;
  const order = useChange<string[]>({
    parts: modParts,
    send: (modIds) => orderMods({ path, query, body: { modIds }, throwOnError: true }),
    show: (next, set) => set(list, inOrder(next)),
  });
  const own = useChange<Owned>({
    parts: modParts,
    send: (body) => setMyMods({ path, body, throwOnError: true }),
    show: ({ have, haveNot }, set) => set(list, withOwned(have, haveNot)),
  });
  return (
    <>
      <Txt tone="muted">{t('Baro_ModsLead')}</Txt>
      {page.lists.length > 1 && (
        <Select
          label={t('Baro_ModList')}
          value={group ?? ''}
          options={page.lists.map(({ groupId, name, count }) => ({
            value: groupId ?? '',
            label: `${name ?? t('Baro_ModServer')} (${count})`,
          }))}
          onChange={(id) => onGroup(id || undefined)}
        />
      )}
      <Button icon="plus" kind="primary" onPress={() => setAdding(true)}>
        {t('Baro_ModAdd')}
      </Button>
      {page.mods.length === 0 ? (
        <Empty title={t('Baro_ModsEmpty')} body={t('Baro_ModsEmptyLead')} />
      ) : (
        <>
          <Card style={{ gap: 10 }}>
            <Txt size="heading">{t('Baro_ModWho')}</Txt>
            <Txt size="small" tone="muted">
              {`${t('Baro_ModMine', mine, page.mods.length)} · ${sizeText(t, totalSize(page.mods), format.number)}`}
            </Txt>
            {mine < page.mods.length && (
              <Button icon="check" onPress={() => own.mutate({ have: ids, haveNot: [] })}>
                {t('Baro_ModHaveAll')}
              </Button>
            )}
            <Compare page={page} onDone={(result) => own.mutate(result)} />
            <Button icon="groups" onPress={() => setWho(true)}>
              {filter.person ? person(filter.person).name : t('Baro_ModWho')}
            </Button>
          </Card>
          <GetThem page={page} group={group} />
          <Input
            label={t('Baro_ModFind')}
            value={filter.find}
            onChangeText={(find) => setFilter({ ...filter, find })}
          />
          <Segments
            value={filter.show}
            options={shows.map((value) => ({ value, label: t(`Baro_ModShow_${value}`) }))}
            onChange={(show) => setFilter({ ...filter, show })}
          />
          <Txt size="caption" tone="subtle">
            {t(filtered ? 'Baro_ModOrderNote' : 'Baro_ModSort')}
          </Txt>
          {mods.length === 0 && <Txt tone="muted">{t('Baro_ModNoneFound')}</Txt>}
          {mods.map((mod) => {
            const at = ids.indexOf(mod.id);
            const move = (to: number) =>
              filtered || to < 0 || to >= ids.length ? undefined : () => order.mutate(moved(ids, at, to));
            return (
              <Mod
                key={mod.id}
                mod={mod}
                me={page.me}
                group={group}
                place={at + 1}
                onUp={move(at - 1)}
                onDown={move(at + 1)}
                onOwn={(have) => own.mutate(have ? { have: [mod.id], haveNot: [] } : { have: [], haveNot: [mod.id] })}
              />
            );
          })}
        </>
      )}
      <Sheet open={adding} close={() => setAdding(false)} title={t('Baro_ModAdd')}>
        <Add group={group} close={() => setAdding(false)} />
      </Sheet>
      <Sheet open={who} close={() => setWho(false)} title={t('Baro_ModWho')}>
        <Txt size="small" tone="muted">
          {t('Baro_ModWhoLead')}
        </Txt>
        {readiness(page).map(({ id, missing }) => (
          <Choice
            key={id}
            label={person(id).name}
            hint={missing > 0 ? t('Baro_ModLacks', missing) : t('Baro_ModReady')}
            selected={filter.person === id}
            onPress={() => {
              setFilter({ ...filter, person: filter.person === id ? undefined : id });
              setWho(false);
            }}
          />
        ))}
      </Sheet>
    </>
  );
}

function useAdd(group: string | undefined, after?: () => void) {
  const t = useText();
  const { path, query } = useMods(group);
  return useChange({
    parts: modParts,
    send: async (text: string) => (await addMods({ path, query, body: { text }, throwOnError: true })).data,
    done: (_, result) => addedText(t, result),
    after,
  });
}

/** The text of a file one picks; nothing when they changed their mind. */
async function readFile() {
  const file = await pickFile(['text/xml', 'application/xml', 'text/plain', 'application/octet-stream']);
  return file && textOf(file);
}

function Add({ group, close }: { group: string | undefined; close: () => void }) {
  const t = useText();
  const [text, setText] = useState('');
  const add = useAdd(group, close);
  return (
    <>
      <Txt tone="muted">{t('Baro_ModsEmptyLead')}</Txt>
      <Input
        label={t('Baro_ModAddText')}
        hint={t('Baro_ModAddHint')}
        value={text}
        onChangeText={setText}
        multiline
        autoCapitalize="none"
        style={{ minHeight: 120 }}
      />
      <Button kind="primary" busy={add.isPending} disabled={!text.trim()} onPress={() => add.mutate(text)}>
        {t('Baro_ModAdd')}
      </Button>
      <Button icon="logs" onPress={() => void readFile().then((file) => file && add.mutate(file))}>
        {t('Baro_ModAddFile')}
      </Button>
    </>
  );
}

/** Marks what someone has by the game's own file. */
function Compare({ page, onDone }: { page: ModsPage; onDone: (result: Owned) => void }) {
  const t = useText();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const read = async () => {
    const text = await readFile();
    if (text === undefined) return;
    const ids = idsInFile(text);
    if (ids.length === 0) return toast({ text: t('Baro_ModNoIds'), bad: true });
    const result = compared(page, ids);
    onDone(result);
    setOpen(false);
    toast({ text: t('Baro_ModCompared', result.have.length, page.mods.length) });
  };
  return (
    <>
      <Button onPress={() => setOpen(true)}>{t('Baro_ModCompare')}</Button>
      <Sheet open={open} close={() => setOpen(false)} title={t('Baro_ModCompare')}>
        <Txt tone="muted">{t('Baro_ModCompareLead')}</Txt>
        <Button kind="primary" icon="logs" onPress={() => void read()}>
          {t('Baro_ModAddFile')}
        </Button>
      </Sheet>
    </>
  );
}

/** How everyone gets the same set: a collection to subscribe to, and a file that puts the mods in order. */
function GetThem({ page, group }: { page: ModsPage; group: string | undefined }) {
  const t = useText();
  const { path, query } = useMods(group);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const { collection } = page;
  const add = useAdd(group);
  const set = useChange<string | null>({
    parts: modParts,
    send: (value) => setModCollection({ path, query, body: { link: value }, throwOnError: true }),
    after: () => setLink(''),
  });
  const save = useChange<Directory, string>({
    parts: [],
    send: async (folder) => {
      const { data } = await getModFile({ path, query, throwOnError: true });
      await folder.createFile(data.name, 'application/xml').write(data.content);
      return data.name;
    },
    done: (_, name) => t('Baro_ModFileDone', name),
  });
  const title = (id: string) => page.mods.find((mod) => mod.id === id)?.title ?? id;
  return (
    <>
      <Button icon="copy" onPress={() => setOpen(true)}>
        {t('Baro_ModGet')}
      </Button>
      <Sheet open={open} close={() => setOpen(false)} title={t('Baro_ModGet')}>
        <Txt>{`1. ${t('Baro_ModStep1')}`}</Txt>
        <Txt>{`2. ${t('Baro_ModStep2')}`}</Txt>
        <Txt>{`3. ${t('Baro_ModStep3')}`}</Txt>
        {collection && (
          <Button kind="primary" icon="external" onPress={() => visit(workshop(collection.id))}>
            {t('Baro_ModCollectionOpen')}
          </Button>
        )}
        <Button
          busy={save.isPending}
          // Android's picker rejects when it is closed.
          onPress={() =>
            void Directory.pickDirectoryAsync().then(
              (folder) => folder && save.mutate(folder),
              () => undefined,
            )
          }
        >
          {t('Baro_ModFile')}
        </Button>
        {collection ? (
          <>
            {collection.missing.length > 0 ? (
              <Txt size="small" tone="warn">
                {t('Baro_ModCollectionMissing', collection.missing.map(title).join(', '))}
              </Txt>
            ) : (
              <Txt size="small" tone="mint">
                {t('Baro_ModCollectionSame')}
              </Txt>
            )}
            {collection.extra.length > 0 && (
              <>
                <Txt size="small">{t('Baro_ModCollectionExtra', collection.extra.length)}</Txt>
                <Button busy={add.isPending} onPress={() => add.mutate(collection.extra.join(' '))}>
                  {t('Baro_ModCollectionTake')}
                </Button>
              </>
            )}
            <Button onPress={() => set.mutate(null)}>{t('Baro_ModCollectionForget')}</Button>
          </>
        ) : (
          <>
            <Txt size="small" tone="muted">
              {t('Baro_ModCollectionNone')}
            </Txt>
            <Button icon="external" onPress={() => visit(makeCollection)}>
              {t('Baro_ModCollectionMake')}
            </Button>
            <Input label={t('Baro_ModCollectionLink')} value={link} onChangeText={setLink} autoCapitalize="none" />
            <Button busy={set.isPending} disabled={!link.trim()} onPress={() => set.mutate(link)}>
              {t('Plan_Save')}
            </Button>
          </>
        )}
        <Txt size="caption" tone="subtle">
          {t('Baro_ModJoin')}
        </Txt>
      </Sheet>
    </>
  );
}

function Chip({ label, text, on, onPress }: { label: string; text: string; on: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: on ? colors.mint : colors.border,
        backgroundColor: on ? colors.surface2 : undefined,
      }}
    >
      <Txt size="small" bold tone={on ? 'mint' : 'muted'}>
        {text}
      </Txt>
    </Pressable>
  );
}

function Mod({
  mod,
  me,
  group,
  place,
  onUp,
  onDown,
  onOwn,
}: {
  mod: ModRow;
  me: string;
  group: string | undefined;
  place: number;
  onUp: (() => void) | undefined;
  onDown: (() => void) | undefined;
  onOwn: (have: boolean) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const { path, query, list } = useMods(group);
  const [asking, setAsking] = useState(false);
  const [talking, setTalking] = useState(false);
  const title = mod.title ?? mod.id;
  const have = mod.owners.includes(me);
  const add = useAdd(group);
  const vote = useChange<boolean | null>({
    parts: modParts,
    send: (value) => voteMod({ path: { ...path, modId: mod.id }, query, body: { for: value }, throwOnError: true }),
    show: (value, set) => set(list, withVote(mod.id, value)),
  });
  const remove = useChange({
    parts: modParts,
    send: () => removeMod({ path: { ...path, modId: mod.id }, query, throwOnError: true }),
    show: (_, set) => set(list, withoutMod(mod.id)),
  });
  const facts = [
    mod.author && t('Baro_ModBy', mod.author),
    mod.size > 0 && sizeText(t, mod.size, format.number),
    mod.updatedAt && !mod.gone && t('Baro_ModUpdated', format.ago(mod.updatedAt)),
    ...mod.tags.slice(0, 2),
  ].filter(Boolean);
  const actions: (Action | false | undefined)[] = [
    onUp && { label: t('Baro_ModUp', title), icon: 'up', onPress: onUp },
    onDown && { label: t('Baro_ModDown', title), icon: 'chevron', onPress: onDown },
    { label: t('Baro_ModOpen', title), icon: 'external', onPress: () => visit(workshop(mod.id)) },
    !!mod.authorId &&
      !!mod.author && {
        label: t('Baro_ModBy', mod.author),
        icon: 'me',
        onPress: () => visit(authorPage(mod.authorId as string)),
      },
    mod.canRemove && {
      label: t('Baro_ModRemove', title),
      icon: 'bin',
      danger: true,
      onPress: () => setAsking(true),
    },
  ];
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('Baro_ModOpen', title)}
          onPress={() => visit(workshop(mod.id))}
          style={{
            width: 76,
            height: 76,
            borderRadius: 8,
            overflow: 'hidden',
            backgroundColor: colors.surface2,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {mod.picture ? (
            <Image
              source={mod.picture}
              contentFit="cover"
              accessible={false}
              style={{ width: '100%', height: '100%' }}
            />
          ) : (
            <Icon name="crate" size={28} color={colors.subtle} />
          )}
        </Pressable>
        <View style={{ flex: 1, gap: 3 }}>
          <Txt bold>{`${place}. ${title}`}</Txt>
          <Txt size="caption" tone="subtle">
            {mod.title ? facts.join(' · ') : t('Baro_ModNoInfo')}
          </Txt>
          {mod.gone && <Badge tone="warn">{t('Baro_ModGone')}</Badge>}
        </View>
        <Menu label={title} actions={actions.filter((action): action is Action => !!action)} />
      </View>
      {mod.needs.map(({ id, title: name }) => (
        <View key={id} style={{ gap: 6 }}>
          <Txt size="small" tone="warn">
            {t('Baro_ModNeeds', name ?? id)}
          </Txt>
          <Button busy={add.isPending} onPress={() => add.mutate(id)}>
            {t('Baro_ModAddOne', name ?? id)}
          </Button>
        </View>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Chip
          label={t('Baro_ModHaveNamed', title)}
          text={`${have ? '✓ ' : ''}${t('Baro_ModHave')}`}
          on={have}
          onPress={() => onOwn(!have)}
        />
        <Chip
          label={t('Baro_ModForNamed', title)}
          text={`${t('Baro_ModFor')} ${mod.for.length}`}
          on={mod.for.includes(me)}
          onPress={() => vote.mutate(mod.for.includes(me) ? null : true)}
        />
        <Chip
          label={t('Baro_ModAgainstNamed', title)}
          text={`${t('Baro_ModAgainst')} ${mod.against.length}`}
          on={mod.against.includes(me)}
          onPress={() => vote.mutate(mod.against.includes(me) ? null : false)}
        />
        <Chip
          label={t('Baro_ModNotesNamed', title, mod.notes.length)}
          text={`${t('Baro_ModNotes')} ${mod.notes.length}`}
          on={false}
          onPress={() => setTalking(true)}
        />
        <Avatars ids={mod.owners} />
      </View>
      <Sheet open={talking} close={() => setTalking(false)} title={title}>
        <Notes mod={mod} group={group} />
      </Sheet>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Baro_ModRemove', title)}
        body={t('Baro_ModRemoveLead')}
        action={t('Baro_ModRemoveYes')}
        onConfirm={() => {
          setAsking(false);
          remove.mutate();
        }}
      />
    </Card>
  );
}

function Notes({ mod, group }: { mod: ModRow; group: string | undefined }) {
  const t = useText();
  const { format } = useServer();
  const { path, query } = useMods(group);
  const [text, setText] = useState('');
  const send = useChange({
    parts: modParts,
    send: () => addModNote({ path: { ...path, modId: mod.id }, query, body: { text }, throwOnError: true }),
    after: () => setText(''),
  });
  const remove = useChange<string>({
    parts: modParts,
    send: (noteId) => removeModNote({ path: { ...path, noteId }, query, throwOnError: true }),
  });
  return (
    <>
      {mod.notes.map((note) => (
        <View key={note.id} style={{ gap: 4 }}>
          <PersonRow id={note.userId} note={format.ago(note.at)}>
            {note.canRemove && (
              <IconButton icon="close" label={t('Baro_ModNoteRemove')} onPress={() => remove.mutate(note.id)} />
            )}
          </PersonRow>
          <Txt>{note.text}</Txt>
        </View>
      ))}
      <Input label={t('Baro_ModNoteText')} value={text} onChangeText={setText} maxLength={500} multiline />
      <Button kind="primary" busy={send.isPending} disabled={!text.trim()} onPress={() => send.mutate()}>
        {t('Baro_ModNoteSend')}
      </Button>
    </>
  );
}
