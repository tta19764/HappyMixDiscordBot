import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import {
  type ClipItem,
  type ClipPage,
  type ClipView,
  deleteClip,
  markClip,
  postClip,
  scanClips,
} from '@/api/generated';
import {
  type ClipChoice,
  clock,
  isNarrowed,
  type Period,
  periodOf,
  periods,
  searchOf,
  startOf,
  viewOf,
  views,
} from '@/clips/choice';
import { useChange } from '../../src/changes';
import { Choice, Select } from '../../src/pickers';
import { visit } from '../../src/pictures';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Button,
  Card,
  Confirm,
  Empty,
  Icon,
  Input,
  Loaded,
  Menu,
  PersonRow,
  Screen,
  Segments,
  Sheet,
  Txt,
  useSource,
} from '../../src/ui';

const labels: Record<ClipView, TextKey> = {
  all: 'Clips_All',
  favorites: 'Clp_Favorites',
  mine: 'Clp_MyClips',
  myFavorites: 'Clp_MyFavorites',
};

type Search = ReturnType<typeof searchOf>;

/** Outplayed clips from the server's channels: watched, kept as favorites and shared again. */
export default function Clips() {
  const t = useText();
  const { server, queries } = useServer();
  const { tab, clip } = useLocalSearchParams<{ tab?: string; clip?: string }>();
  const [view, setView] = useState<ClipView>(viewOf(tab));
  const [choice, setChoice] = useState<ClipChoice>({});
  // A notice leads to one clip, which may not be in the list.
  const [single, setSingle] = useState(clip);
  const search = searchOf(view, choice);
  const query = useInfiniteQuery(queries.clipList(search));
  const [first] = query.data?.pages ?? [];
  const clips = query.data?.pages.flatMap((page) => page.clips) ?? [];
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Clips_Title')}</Txt>
      <Segments
        value={view}
        onChange={(next) => {
          setView(next);
          setChoice({});
        }}
        options={(Object.keys(views) as ClipView[]).map((value) => ({ value, label: t(labels[value]) }))}
      />
      {first && (first.games.length > 0 || isNarrowed(choice)) && (
        <Filters page={first} view={view} choice={choice} change={setChoice} />
      )}
      <Loaded query={query}>
        {() => (
          <>
            {clips.length === 0 && (
              <Empty
                title={t(isNarrowed(choice) ? 'Clp_NoMatch' : `Clp_Empty_${view}`)}
                body={isNarrowed(choice) ? undefined : t(`Clp_EmptyBody_${view}`)}
              />
            )}
            {clips.map((item) => (
              <ClipCard key={item.id} clip={item} search={search} />
            ))}
            {query.hasNextPage && (
              <Button busy={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()}>
                {t('Mg_More')}
              </Button>
            )}
          </>
        )}
      </Loaded>
      {server.administrator && first && <Scan running={first.scanning} />}
      {single && <OneClip id={single} search={search} close={() => setSingle(undefined)} />}
    </Screen>
  );
}

function Scan({ running }: { running: boolean }) {
  const t = useText();
  const { server } = useServer();
  const scan = useChange({
    parts: [['clips', 'list']],
    send: () => scanClips({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Clp_ScanStarted'),
  });
  return (
    <Button icon="refresh" disabled={running} busy={scan.isPending} onPress={() => scan.mutate()}>
      {t(running ? 'Clp_Scanning' : 'Clp_Scan')}
    </Button>
  );
}

function Filters({
  page,
  view,
  choice,
  change,
}: {
  page: ClipPage;
  view: ClipView;
  choice: ClipChoice;
  change: (next: ClipChoice) => void;
}) {
  const t = useText();
  const { person, format } = useServer();
  const today = format.dateOf(new Date());
  const counted = (name: string, count: number) => `${name} (${format.number(count)})`;
  const authors = page.authors
    .map(({ userId, count }) => ({ value: userId, name: person(userId).name, count }))
    .sort((one, other) => one.name.localeCompare(other.name));
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(page.games.length > 1 || choice.game) && (
          <Select
            label={t('Clp_Games')}
            value={choice.game ?? ''}
            onChange={(game) => change({ ...choice, game: game || undefined })}
            options={[
              { value: '', label: t('Nw_AllGames') },
              ...page.games.map((item) => ({ value: item.game, label: counted(item.name, item.count) })),
            ]}
          />
        )}
        {view !== 'mine' && (
          <Select
            label={t('Clp_By')}
            value={choice.by ?? ''}
            onChange={(by) => change({ ...choice, by: by || undefined })}
            options={[
              { value: '', label: t('Clp_Anyone') },
              // Their clips may not fit the other filters.
              ...(choice.by && !authors.some(({ value }) => value === choice.by)
                ? [{ value: choice.by, label: person(choice.by).name }]
                : []),
              ...authors.map(({ value, name, count }) => ({ value, label: counted(name, count) })),
            ]}
          />
        )}
        <Select<Period>
          label={t('Clp_When')}
          value={periodOf(choice, today)}
          onChange={(next) =>
            change({ ...choice, from: next === 'any' || next === 'days' ? undefined : startOf(next, today) })
          }
          options={(['any', ...(Object.keys(periods) as (keyof typeof periods)[])] as const).map((value) => ({
            value,
            label: t(`Clp_When_${value}`),
          }))}
        />
        <Select
          label={t('Mg_Sort')}
          value={choice.oldest ? 'oldest' : 'newest'}
          onChange={(order) => change({ ...choice, oldest: order === 'oldest' ? 1 : undefined })}
          options={[
            { value: 'newest', label: t('Clp_Newest') },
            { value: 'oldest', label: t('Clp_Oldest') },
          ]}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 24 }}>
        <Txt size="small" tone="muted" style={{ flex: 1 }}>
          {t.count('Clp_Count', page.total)}
        </Txt>
        {isNarrowed(choice) && (
          <Button kind="quiet" onPress={() => change({})}>
            {t('Clp_Clear')}
          </Button>
        )}
      </View>
    </View>
  );
}

function ClipCard({ clip, search, gone }: { clip: ClipItem; search: Search; gone?: () => void }) {
  const { format } = useServer();
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Cover clip={clip} />
      <View style={{ padding: 12, gap: 10 }}>
        <Txt bold>{clip.gameName}</Txt>
        <PersonRow id={clip.authorId} note={format.ago(clip.postedAt)}>
          <ClipMenu clip={clip} gone={gone} />
        </PersonRow>
        <Favorites clip={clip} search={search} />
      </View>
    </Card>
  );
}

/** The clip's picture, which plays it: the video itself, or its page when Outplayed didn't tell where the video is. */
function Cover({ clip }: { clip: ClipItem }) {
  const t = useText();
  const colors = useColors();
  const { person } = useServer();
  const [failed, setFailed] = useState(false);
  const source = useSource(failed ? null : (clip.imageUrl ?? clip.gameImageUrl));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Clips_Open', clip.gameName, person(clip.authorId).name)}
      onPress={() => visit(clip.videoUrl ?? clip.url)}
      style={{ aspectRatio: 16 / 9, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}
    >
      {source && (
        <Image
          source={source}
          // The game's own picture only stands in for a missing one.
          style={{ position: 'absolute', inset: 0, opacity: clip.imageUrl ? 1 : 0.6 }}
          contentFit="cover"
          accessible={false}
          onError={() => setFailed(true)}
        />
      )}
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0,0,0,0.6)',
        }}
      >
        <Icon name="play" color="#fff" />
      </View>
      {clip.lengthSeconds !== null && (
        <View
          style={{
            position: 'absolute',
            right: 8,
            bottom: 8,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 4,
            backgroundColor: 'rgba(0,0,0,0.7)',
          }}
        >
          <Txt size="caption" style={{ color: '#fff' }}>
            {clock(clip.lengthSeconds)}
          </Txt>
        </View>
      )}
    </Pressable>
  );
}

const kinds = { mine: 'star', favorite: 'trophy' } as const;

/** One's own favorite and the server's. */
function Favorites({ clip, search }: { clip: ClipItem; search: Search }) {
  const t = useText();
  const { server, queries } = useServer();
  const change = useChange<{ kind: keyof typeof kinds; on: boolean }>({
    // The list isn't read again: a clip that is no favorite any more stays until the list is opened again.
    parts: [['home', 'clips']],
    send: ({ kind, on }) =>
      markClip({
        path: { guildId: server.id, clipId: clip.id },
        body: { server: kind === 'favorite', favorite: on },
        throwOnError: true,
      }),
    show: ({ kind, on }, set) => {
      const mark = (item: ClipItem) => (item.id === clip.id ? { ...item, [kind]: on } : item);
      set(queries.clipList(search), (all) => ({
        ...all,
        pages: all.pages.map((page) => ({ ...page, clips: page.clips.map(mark) })),
      }));
      set(queries.clip(clip.id), mark);
    },
  });
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(Object.keys(kinds) as (keyof typeof kinds)[]).map((kind) => (
        <Button
          key={kind}
          icon={kinds[kind]}
          selected={clip[kind]}
          style={{ flex: 1, paddingHorizontal: 8 }}
          onPress={() => change.mutate({ kind, on: !clip[kind] })}
        >
          {t(kind === 'mine' ? 'Clp_Mine' : 'Clp_Server')}
        </Button>
      ))}
    </View>
  );
}

function ClipMenu({ clip, gone }: { clip: ClipItem; gone?: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [open, setOpen] = useState<'post' | 'delete'>();
  const close = () => setOpen(undefined);
  const remove = useChange<void, { data: { messageDeleted: boolean } }>({
    parts: [['clips'], ['home', 'clips']],
    send: () => deleteClip({ path: { guildId: server.id, clipId: clip.id }, throwOnError: true }),
    done: (_, { data }) => t(data.messageDeleted ? 'Clp_Deleted' : 'Clp_DeletedOnly'),
    after: () => {
      close();
      gone?.();
    },
  });
  return (
    <>
      <Menu
        label={t('Clp_More')}
        actions={[
          { label: t('Clp_Post'), icon: 'bell', onPress: () => setOpen('post') },
          { label: t('Clp_Outplayed'), icon: 'external', onPress: () => visit(clip.url) },
          // Discord's app opens its own links.
          { label: t('Clp_Message'), icon: 'external', onPress: () => void Linking.openURL(clip.messageUrl) },
          ...(server.administrator
            ? [
                {
                  label: t('Clp_Delete'),
                  icon: 'close' as const,
                  danger: true,
                  onPress: () => setOpen('delete'),
                },
              ]
            : []),
        ]}
      />
      {open === 'post' && <PostSheet clip={clip} close={close} />}
      <Confirm
        open={open === 'delete'}
        close={close}
        title={t('Clp_DeleteAsk')}
        body={t('Clp_DeleteBody')}
        action={t('Clp_Delete')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

/** Shares a clip in a Discord channel where both the member and HappyMix may write. */
function PostSheet({ clip, close }: { clip: ClipItem; close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const channels = useQuery(queries.clipChannels);
  const [channel, setChannel] = useState<string>();
  const [text, setText] = useState('');
  const chosen = channels.data?.find(({ id }) => id === channel);
  const search = text.trim().toLocaleLowerCase();
  const post = useChange<string>({
    parts: [],
    send: (channelId) =>
      postClip({ path: { guildId: server.id, clipId: clip.id }, body: { channelId }, throwOnError: true }),
    done: () => t('Clp_Posted', `#${chosen?.name}`),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Clp_Post')}>
      <Txt size="small" tone="muted">
        {t('Clp_PostLead')}
      </Txt>
      <Loaded query={channels}>
        {(list) => (
          <>
            {list.length === 0 && <Empty title={t('Clp_NoChannels')} />}
            {list.length > 8 && <Input label={t('Clp_FindChannel')} value={text} onChangeText={setText} />}
            {list
              .filter(({ name }) => name.toLocaleLowerCase().includes(search))
              .map(({ id, name }) => (
                <Choice key={id} label={`# ${name}`} selected={id === channel} onPress={() => setChannel(id)} />
              ))}
          </>
        )}
      </Loaded>
      <Button kind="primary" busy={post.isPending} disabled={!chosen} onPress={() => chosen && post.mutate(chosen.id)}>
        {chosen ? t('Clp_PostIn', `#${chosen.name}`) : t('Clp_PickChannel')}
      </Button>
    </Sheet>
  );
}

function OneClip({ id, search, close }: { id: string; search: Search; close: () => void }) {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.clip(id));
  return (
    <Sheet open close={close} title={t('Clips_Title')}>
      {query.isError ? (
        <Empty title={t('Clp_Missing')} body={t('Clp_MissingBody')} />
      ) : (
        <Loaded query={query}>{(clip) => <ClipCard clip={clip} search={search} gone={close} />}</Loaded>
      )}
      <Button onPress={close}>{t('Close')}</Button>
    </Sheet>
  );
}
