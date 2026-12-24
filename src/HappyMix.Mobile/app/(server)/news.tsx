import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  addNews,
  deleteNews,
  followNews,
  type NewsGame,
  type NewsKind,
  type NewsPost,
  setNewsKinds,
} from '@/api/generated';
import { gameEntry } from '@/groups/steam';
import { useChange } from '../../src/changes';
import { Choice, Select } from '../../src/pickers';
import { GamePicture, visit } from '../../src/pictures';
import { useServer, useText } from '../../src/server';
import {
  Avatars,
  BackButton,
  Badge,
  Button,
  Card,
  Confirm,
  Empty,
  Input,
  Loaded,
  Menu,
  Screen,
  Segments,
  Sheet,
  Toggle,
  type Tone,
  Txt,
} from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

const tones: Record<NewsKind, Tone> = { patchNotes: 'good', announcements: 'info', press: 'plain' };
const allKinds = Object.keys(tones) as NewsKind[];
const parts = [['news']];

/** News of Steam games: the latest posts, and which games are posted to Discord. */
export default function News() {
  const t = useText();
  const { queries } = useServer();
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'latest' | 'games'>(asked === 'games' ? 'games' : 'latest');
  const [adding, setAdding] = useState(false);
  const query = useQuery(queries.news);
  const posts = useQuery(queries.newsPosts);
  return (
    <Screen onRefresh={() => Promise.all([query.refetch(), posts.refetch()])}>
      <BackButton to="/more" />
      <Txt size="title">{t('GameNews_Title')}</Txt>
      <Segments
        value={tab}
        onChange={setTab}
        options={[
          { value: 'latest', label: t('Nw_Latest') },
          { value: 'games', label: t('Nw_Games') },
        ]}
      />
      <Loaded query={query}>
        {(games) => (
          <>
            {games.length === 0 ? (
              <Empty title={t('Nw_None')} body={t('Nw_NoneBody')} />
            ) : tab === 'games' ? (
              games.map((game) => <GameCard key={game.appId} game={game} />)
            ) : (
              <Loaded query={posts}>
                {(page) => <Latest games={games} posts={page.posts} silent={page.silent} />}
              </Loaded>
            )}
            {(tab === 'games' || games.length === 0) && (
              <Button icon="plus" onPress={() => setAdding(true)}>
                {t('Nw_Add')}
              </Button>
            )}
            {adding && <AddNews known={games} close={() => setAdding(false)} />}
          </>
        )}
      </Loaded>
    </Screen>
  );
}

const atOnce = 20;

function Latest({ games, posts, silent }: { games: NewsGame[]; posts: NewsPost[]; silent: string[] }) {
  const t = useText();
  const [kind, setKind] = useState<NewsKind | 'all'>('all');
  const [game, setGame] = useState('');
  const [shown, setShown] = useState(atOnce);
  const found = posts.filter(
    (post) => (kind === 'all' || post.kind === kind) && (!game || String(post.appId) === game),
  );
  return (
    <>
      <Segments
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: t('Mg_All') },
          ...allKinds.map((value) => ({ value, label: t(`Nw_Kind_${value}`) })),
        ]}
      />
      {games.length > 1 && (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Nw_Game')}
            value={game}
            onChange={setGame}
            options={[
              { value: '', label: t('Nw_AllGames') },
              ...games.map((item) => ({ value: String(item.appId), label: item.name })),
            ]}
          />
        </View>
      )}
      {silent.length > 0 && (
        <Txt size="small" tone="warn">
          {t('Nw_Silent', silent.join(', '))}
        </Txt>
      )}
      {found.length === 0 && <Empty title={t('Nw_NoPosts')} body={t('Nw_NoPostsBody')} />}
      {found.slice(0, shown).map((post) => (
        <Post key={`${post.appId}-${post.id}`} post={post} />
      ))}
      {found.length > shown && <Button onPress={() => setShown(shown + atOnce)}>{t('Nw_More')}</Button>}
    </>
  );
}

function Post({ post }: { post: NewsPost }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Pressable accessibilityRole="link" onPress={() => visit(post.url)}>
      <Card style={{ flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center' }}>
        <GamePicture appId={String(post.appId)} width={96} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt bold lines={3}>
            {post.title}
          </Txt>
          <Txt size="small" tone="muted" lines={1}>
            {[post.game, post.source].filter(Boolean).join(', ')}
          </Txt>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Badge tone={tones[post.kind]}>{t(`Nw_Kind_${post.kind}`)}</Badge>
            <Txt size="caption" tone="subtle">
              {format.ago(post.at)}
            </Txt>
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

function GameCard({ game }: { game: NewsGame }) {
  const t = useText();
  const { server, queries, session } = useServer();
  const [open, setOpen] = useState<'kinds' | 'delete'>();
  const path = { guildId: server.id, appId: game.appId };
  const send = (follows: boolean) => followNews({ path, body: { follows }, throwOnError: true });
  const follow = useChange<boolean>({
    parts,
    send,
    done: (follows) => t(follows ? 'Nw_Followed' : 'Nw_Unfollowed', game.name),
    undo: (follows) => () => send(!follows),
    show: (follows, set) =>
      set(queries.news, (list) =>
        list.map((item) => {
          if (item.appId !== game.appId) return item;
          const others = item.followers.filter((id) => id !== session.userId);
          return { ...item, follows, followers: follows ? [...others, session.userId] : others };
        }),
      ),
  });
  const remove = useChange({
    parts,
    send: () => deleteNews({ path, throwOnError: true }),
    done: () => t('Nw_Deleted', game.name),
    after: () => setOpen(undefined),
  });
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <GamePicture appId={String(game.appId)} width={96} />
        <View style={{ flex: 1 }}>
          <Txt bold>{game.name}</Txt>
          <Txt size="small" tone="muted">
            {game.channel ? `#${game.channel}` : t('Nw_NoChannel')}
          </Txt>
        </View>
        {game.canManage && (
          <Menu
            label={t('Nw_Manage', game.name)}
            actions={[
              ...(game.deleting
                ? []
                : [{ label: t('Nw_ChangeKinds'), icon: 'settings' as const, onPress: () => setOpen('kinds') }]),
              { label: t('Nw_Delete'), icon: 'close', danger: true, onPress: () => setOpen('delete') },
            ]}
          />
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {game.kinds.map((kind) => (
          <Badge key={kind} tone={tones[kind]}>
            {t(`Nw_Kind_${kind}`)}
          </Badge>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Avatars ids={game.followers} />
        <Txt size="small" tone="muted">
          {game.followers.length > 0 ? t.count('Nw_Followers', game.followers.length) : t('Nw_NoFollowers')}
        </Txt>
      </View>
      {game.deleting ? (
        <Txt size="small" tone="warn">
          {t('Nw_Deleting')}
        </Txt>
      ) : (
        <Button
          kind={game.follows ? 'plain' : 'primary'}
          icon={game.follows ? 'check' : 'bell'}
          selected={game.follows}
          busy={follow.isPending}
          onPress={() => follow.mutate(!game.follows)}
        >
          {t(game.follows ? 'Nw_Following' : 'Nw_Follow')}
        </Button>
      )}
      {open === 'kinds' && <ChangeKinds game={game} close={() => setOpen(undefined)} />}
      <Confirm
        open={open === 'delete'}
        close={() => setOpen(undefined)}
        title={t('Nw_DeleteAsk', game.name)}
        body={t('Nw_DeleteBody')}
        action={t('Nw_Delete')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Card>
  );
}

function Kinds({ value, onChange }: { value: NewsKind[]; onChange: (value: NewsKind[]) => void }) {
  const t = useText();
  return (
    <View>
      <Txt size="small" bold>
        {t('Nw_WhatToPost')}
      </Txt>
      {allKinds.map((kind) => (
        <Toggle
          key={kind}
          label={t(`Nw_Kind_${kind}`)}
          hint={t(`Nw_Kind_${kind}_Help`)}
          value={value.includes(kind)}
          onChange={(on) => onChange(on ? [...value, kind] : value.filter((item) => item !== kind))}
        />
      ))}
      {value.length === 0 && (
        <Txt size="small" tone="danger">
          {t('Nw_PickOne')}
        </Txt>
      )}
    </View>
  );
}

function ChangeKinds({ game, close }: { game: NewsGame; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [value, setValue] = useState(game.kinds);
  const save = useChange({
    parts,
    send: () =>
      setNewsKinds({ path: { guildId: server.id, appId: game.appId }, body: { kinds: value }, throwOnError: true }),
    done: () => t('Nw_Saved'),
    after: close,
  });
  return (
    <Sheet open close={close} title={game.name}>
      <Txt size="small" tone="muted">
        {t('Nw_KindsLead')}
      </Txt>
      <Kinds value={value} onChange={setValue} />
      <Button kind="primary" busy={save.isPending} disabled={value.length === 0} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}

/** A game from a Steam link, from Steam's search, or one of one's own. */
function AddNews({ known, close }: { known: NewsGame[]; close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<{ appId: string; name: string }>();
  const [value, setValue] = useState<NewsKind[]>(['patchNotes', 'announcements']);
  const search = useDebounced(text.trim());
  const entry = gameEntry(search);
  const number = entry.steam ?? (/^\d{2,10}$/.test(search) ? search : null);
  const { data: found, isFetching } = useQuery({
    ...queries.media('game', search),
    enabled: search.length > 1 && !number,
  });
  const { data: mine } = useQuery(queries.myGames);
  const wanted = search.toLocaleLowerCase();
  const all = [
    ...(found ?? []).flatMap((game) =>
      game.source === 'steam' && game.externalId ? [{ appId: game.externalId, name: game.title }] : [],
    ),
    ...(mine?.games ?? []).flatMap((game) =>
      game.appId && (number ? game.appId === number : game.name.toLocaleLowerCase().includes(wanted))
        ? [{ appId: game.appId, name: game.name }]
        : [],
    ),
    ...(number ? [{ appId: number, name: entry.steam ? entry.name : `Steam ${number}` }] : []),
  ];
  const taken = new Set(known.map(({ appId }) => String(appId)));
  // Of the same game twice the first stays, so a link comes last: it may not have the name.
  const choices = all
    .filter(({ appId }, index) => !taken.has(appId) && all.findIndex((game) => game.appId === appId) === index)
    .slice(0, 8);
  const add = useChange<{ appId: string; name: string }>({
    parts,
    send: ({ appId, name }) =>
      addNews({
        path: { guildId: server.id },
        body: { appId: Number(appId), name: name.trim().slice(0, 65), kinds: value },
        throwOnError: true,
      }),
    done: ({ name }) => t('Nw_Added', name.trim()),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Nw_AddTitle')}>
      <Txt size="small" tone="muted">
        {t('Nw_AddLead')}
      </Txt>
      {picked ? (
        <>
          <GamePicture appId={picked.appId} width={140} />
          <Input
            label={t('Nw_Name')}
            value={picked.name}
            maxLength={65}
            onChangeText={(name) => setPicked({ ...picked, name })}
          />
          <Kinds value={value} onChange={setValue} />
          <Button
            kind="primary"
            busy={add.isPending}
            disabled={!picked.name.trim() || value.length === 0}
            onPress={() => add.mutate(picked)}
          >
            {t('Nw_Add')}
          </Button>
          <Button onPress={() => setPicked(undefined)}>{t('Nw_Other')}</Button>
        </>
      ) : (
        <>
          <Input label={t('Nw_Find')} value={text} onChangeText={setText} autoCapitalize="none" />
          {choices.map((game) => (
            <Choice
              key={game.appId}
              label={game.name}
              selected={false}
              before={<GamePicture appId={game.appId} width={72} />}
              onPress={() => setPicked(game)}
            />
          ))}
          {choices.length === 0 && !isFetching && (
            <Txt size="small" tone="muted">
              {t(number && taken.has(number) ? 'Nw_Taken' : 'Nw_PasteLink')}
            </Txt>
          )}
        </>
      )}
    </Sheet>
  );
}
