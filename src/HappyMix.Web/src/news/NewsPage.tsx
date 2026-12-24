import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import {
  addNews,
  deleteNews,
  followNews,
  type NewsGame,
  type NewsKind,
  type NewsPost,
  setNewsKinds,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, IconButton, type Tone } from '@/components/ui';
import { GamePicture } from '@/games/GamePicture';
import { ActionMenu, Confirm } from '@/groups/parts';
import { gameEntry } from '@/groups/steam';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Avatars, Check, Choice, Empty, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const kinds: Record<NewsKind, { label: TextKey; help: TextKey; tone: Tone }> = {
  patchNotes: { label: 'Nw_Kind_patchNotes', help: 'Nw_Kind_patchNotes_Help', tone: 'good' },
  announcements: { label: 'Nw_Kind_announcements', help: 'Nw_Kind_announcements_Help', tone: 'info' },
  press: { label: 'Nw_Kind_press', help: 'Nw_Kind_press_Help', tone: 'plain' },
};
const allKinds = Object.keys(kinds) as NewsKind[];
const refresh = [['news']];

/** News of Steam games: the latest posts, and which games are posted to Discord. */
export function NewsPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.news);
  const [adding, setAdding] = useState(false);
  const open = tab === 'games' ? tab : undefined;
  return (
    <>
      <PageHead
        title={t('GameNews_Title')}
        lead={t('Nw_Lead')}
        aside={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t('Nw_Add')}
          </Button>
        }
      />
      <Tabs
        label={t('GameNews_Title')}
        page="news"
        open={open}
        items={[{ label: t('Nw_Latest') }, { key: 'games', label: t('Nw_Games'), count: query.data?.length }]}
      />
      <Loaded query={query} skeleton="h-120">
        {(games) =>
          games.length === 0 ? (
            <Empty title={t('Nw_None')} body={t('Nw_NoneBody')}>
              <Button onClick={() => setAdding(true)}>
                <Icon name="plus" />
                {t('Nw_Add')}
              </Button>
            </Empty>
          ) : open ? (
            <Games games={games} />
          ) : (
            <Latest games={games} />
          )
        }
      </Loaded>
      <AddNews open={adding} close={() => setAdding(false)} known={query.data ?? []} />
    </>
  );
}

const shownAtOnce = 24;

function Latest({ games }: { games: NewsGame[] }) {
  const t = useText();
  const { queries, format } = useServer();
  const [kind, setKind] = useState<NewsKind | 'all'>('all');
  const [game, setGame] = useState('');
  const [shown, setShown] = useState(shownAtOnce);
  return (
    <Loaded query={useQuery(queries.newsPosts)} skeleton="h-120">
      {({ posts, silent }) => {
        const found = posts.filter(
          (post) => (kind === 'all' || post.kind === kind) && (!game || String(post.appId) === game),
        );
        return (
          <div className="page-in">
            <div className="mb-4 flex flex-wrap gap-3">
              <Segments
                label={t('Nw_Kinds')}
                value={kind}
                options={[
                  { value: 'all', label: t('Mg_All') },
                  ...allKinds.map((value) => ({ value, label: t(kinds[value].label) })),
                ]}
                onChange={setKind}
              />
              {games.length > 1 && (
                <select
                  aria-label={t('Nw_Game')}
                  value={game}
                  onChange={(event) => setGame(event.target.value)}
                  className={cn(inputClass, 'md:w-auto')}
                >
                  <option value="">{t('Nw_AllGames')}</option>
                  {games.map((item) => (
                    <option key={item.appId} value={item.appId}>
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {silent.length > 0 && (
              <p className="mb-4 rounded-card bg-warn-tint p-3 text-small text-warn">
                {t('Nw_Silent', format.list(silent))}
              </p>
            )}
            {found.length === 0 ? (
              <Empty title={t('Nw_NoPosts')} body={t('Nw_NoPostsBody')} />
            ) : (
              <ul className="grid auto-rows-fr grid-cols-1 gap-3 lg:grid-cols-2">
                {found.slice(0, shown).map((post) => (
                  <li key={`${post.appId}-${post.id}`} className="flex min-w-0">
                    <Post post={post} />
                  </li>
                ))}
              </ul>
            )}
            {found.length > shown && (
              <Button className="mt-4 w-full" onClick={() => setShown(shown + shownAtOnce)}>
                {t('Nw_More')}
              </Button>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

function Post({ post }: { post: NewsPost }) {
  const t = useText();
  const { format } = useServer();
  return (
    <a
      href={post.url}
      target="_blank"
      rel="noreferrer"
      className="icon-host flex w-full min-w-0 items-center gap-4 rounded-card border border-border bg-surface p-3 transition-colors duration-120 hover:border-border-hover hover:bg-hover"
    >
      <GamePicture url={null} appId={String(post.appId)} className="w-28 rounded-control sm:w-36" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium">{post.title}</span>
        <span className="mt-1 block truncate text-small text-text-muted">
          {[post.game, post.source].filter(Boolean).join(', ')}
        </span>
        <span className="mt-1.5 flex items-center gap-2 text-caption text-text-subtle">
          <Badge tone={kinds[post.kind].tone}>{t(kinds[post.kind].label)}</Badge>
          <time dateTime={post.at}>{format.ago(post.at)}</time>
        </span>
      </span>
      <Icon name="external" className="shrink-0 text-text-subtle" />
    </a>
  );
}

function Games({ games }: { games: NewsGame[] }) {
  const [changing, setChanging] = useState<NewsGame>();
  const [deleting, setDeleting] = useState<NewsGame>();
  return (
    <>
      <ul className="page-in grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {games.map((game) => (
          <li key={game.appId} className="flex min-w-0">
            <GameCard game={game} change={() => setChanging(game)} remove={() => setDeleting(game)} />
          </li>
        ))}
      </ul>
      {changing && <ChangeKinds key={changing.appId} game={changing} close={() => setChanging(undefined)} />}
      <DeleteNews game={deleting} close={() => setDeleting(undefined)} />
    </>
  );
}

function GameCard({ game, change, remove }: { game: NewsGame; change: () => void; remove: () => void }) {
  const t = useText();
  const { server, queries, session } = useServer();
  const me = session.userId;
  const send = (follows: boolean) =>
    followNews({ path: { guildId: server.id, appId: game.appId }, body: { follows }, throwOnError: true });
  const follow = useChange<boolean>({
    refresh,
    send,
    done: (follows) => t(follows ? 'Nw_Followed' : 'Nw_Unfollowed', game.name),
    undo: (follows) => () => send(!follows),
    show: (follows, set) =>
      set(queries.news, (list) =>
        list.map((item) =>
          item.appId === game.appId
            ? {
                ...item,
                follows,
                followers: follows ? [...item.followers, me] : item.followers.filter((id) => id !== me),
              }
            : item,
        ),
      ),
  });
  return (
    <Card className="flex w-full min-w-0 flex-col overflow-hidden">
      <GamePicture url={null} appId={String(game.appId)} className="w-full" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-1 text-heading font-semibold">{game.name}</h2>
            <p className="truncate text-small text-text-muted">
              {game.channel ? (
                <a
                  href={`https://discord.com/channels/${server.id}/${game.channelId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-text hover:underline"
                >
                  #{game.channel}
                </a>
              ) : (
                t('Nw_NoChannel')
              )}
            </p>
          </div>
          {game.canManage && (
            <ActionMenu
              trigger={
                <IconButton label={t('Nw_Manage', game.name)} className="-mt-1 -mr-1">
                  <Icon name="more" />
                </IconButton>
              }
              actions={[
                ...(game.deleting ? [] : [{ label: t('Nw_ChangeKinds'), icon: 'settings' as const, onSelect: change }]),
                { label: t('Nw_Delete'), icon: 'close', danger: true, onSelect: remove },
              ]}
            />
          )}
        </div>
        <p className="flex flex-wrap gap-1.5">
          {game.kinds.map((kind) => (
            <Badge key={kind} tone={kinds[kind].tone}>
              {t(kinds[kind].label)}
            </Badge>
          ))}
        </p>
        <div className="mt-auto flex min-h-7 items-center gap-3 text-small text-text-muted">
          <Avatars ids={game.followers} />
          {game.followers.length > 0 ? t.count('Nw_Followers', game.followers.length) : t('Nw_NoFollowers')}
        </div>
        {game.deleting ? (
          <p className="rounded-control bg-warn-tint p-2.5 text-small text-warn">{t('Nw_Deleting')}</p>
        ) : (
          <Button
            variant={game.follows ? 'secondary' : 'primary'}
            aria-pressed={game.follows}
            busy={follow.isPending}
            onClick={() => follow.mutate(!game.follows)}
            className="w-full"
          >
            <Icon name={game.follows ? 'check' : 'bell'} />
            {t(game.follows ? 'Nw_Following' : 'Nw_Follow')}
          </Button>
        )}
      </div>
    </Card>
  );
}

function Kinds({ value, onChange }: { value: NewsKind[]; onChange: (value: NewsKind[]) => void }) {
  const t = useText();
  return (
    <fieldset>
      <legend className="mb-1 text-small font-medium">{t('Nw_WhatToPost')}</legend>
      {allKinds.map((kind) => (
        <Check
          key={kind}
          label={t(kinds[kind].label)}
          hint={t(kinds[kind].help)}
          checked={value.includes(kind)}
          onChange={() => onChange(value.includes(kind) ? value.filter((item) => item !== kind) : [...value, kind])}
        />
      ))}
      {value.length === 0 && <p className="text-small text-danger">{t('Nw_PickOne')}</p>}
    </fieldset>
  );
}

function ChangeKinds({ game, close }: { game: NewsGame; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [value, setValue] = useState(game.kinds);
  const save = useChange({
    refresh,
    send: () =>
      setNewsKinds({
        path: { guildId: server.id, appId: game.appId },
        body: { kinds: value },
        throwOnError: true,
      }),
    done: 'Nw_Saved',
    after: close,
  });
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && close()}
      title={game.name}
      description={t('Nw_KindsLead')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          busy={save.isPending}
          disabled={value.length === 0}
          onClick={() => save.mutate()}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <Kinds value={value} onChange={setValue} />
    </Sheet>
  );
}

function DeleteNews({ game, close }: { game: NewsGame | undefined; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const remove = useChange<NewsGame>({
    refresh,
    send: ({ appId }) => deleteNews({ path: { guildId: server.id, appId }, throwOnError: true }),
    done: ({ name }) => t('Nw_Deleted', name),
    after: close,
  });
  return (
    <Confirm
      open={game !== undefined}
      close={close}
      title={t('Nw_DeleteAsk', game?.name ?? '')}
      action={t('Nw_Delete')}
      busy={remove.isPending}
      onConfirm={() => game && remove.mutate(game)}
    >
      <p>{t('Nw_DeleteBody')}</p>
    </Confirm>
  );
}

/** A game from a Steam link, from Steam's search, or one of one's own. */
function AddNews({ open, close, known }: { open: boolean; close: () => void; known: NewsGame[] }) {
  const t = useText();
  const { server, queries } = useServer();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<{ appId: string; name: string }>();
  const [value, setValue] = useState<NewsKind[]>(['patchNotes', 'announcements']);
  const search = useDebounced(text.trim(), 300);
  const entry = gameEntry(search);
  const number = entry.steam ?? (/^\d{2,10}$/.test(search) ? search : null);
  const { data: found, isFetching } = useQuery({
    ...queries.media('game', search),
    enabled: open && search.length > 1 && !number,
  });
  const { data: mine } = useQuery({ ...queries.myGames, enabled: open });
  const taken = new Set(known.map(({ appId }) => String(appId)));
  const wanted = search.toLocaleLowerCase();
  const own = (mine?.games ?? []).flatMap((game) =>
    game.appId &&
    !taken.has(game.appId) &&
    (number ? game.appId === number : game.name.toLocaleLowerCase().includes(wanted))
      ? [{ appId: game.appId, name: game.name }]
      : [],
  );
  const steam = (found ?? []).flatMap((game) =>
    game.source === 'steam' && game.externalId && !taken.has(game.externalId)
      ? [{ appId: game.externalId, name: game.title }]
      : [],
  );
  const linked =
    number && !taken.has(number) ? [{ appId: number, name: entry.steam ? entry.name : `Steam ${number}` }] : [];
  const choices = [...new Map([...linked, ...steam, ...own].reverse().map((game) => [game.appId, game])).values()]
    .reverse()
    .slice(0, 8);
  const leave = () => {
    setText('');
    setPicked(undefined);
    close();
  };
  const add = useChange<{ appId: string; name: string }>({
    refresh,
    send: (game) =>
      addNews({
        path: { guildId: server.id },
        body: { appId: Number(game.appId), name: game.name.slice(0, 65), kinds: value },
        throwOnError: true,
      }),
    done: ({ name }) => t('Nw_Added', name),
    after: leave,
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && leave()}
      title={t('Nw_AddTitle')}
      description={t('Nw_AddLead')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          busy={add.isPending}
          disabled={!picked?.name.trim() || value.length === 0}
          onClick={() => picked && add.mutate({ ...picked, name: picked.name.trim() })}
        >
          {t('Nw_Add')}
        </Button>
      }
    >
      {picked ? (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-card border border-brand p-3">
            <GamePicture url={null} appId={picked.appId} className="w-24 rounded-control" />
            <input
              aria-label={t('Nw_Name')}
              value={picked.name}
              maxLength={65}
              onChange={(event) => setPicked({ ...picked, name: event.target.value })}
              className={inputClass}
            />
            <IconButton label={t('Nw_Other')} onClick={() => setPicked(undefined)}>
              <Icon name="close" />
            </IconButton>
          </div>
          <Kinds value={value} onChange={setValue} />
        </div>
      ) : (
        <>
          <input
            type="search"
            aria-label={t('Nw_Find')}
            placeholder={t('Nw_Find')}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={inputClass}
          />
          <ul className={cn('mt-3 space-y-2 transition-opacity', isFetching && 'opacity-60')}>
            {choices.map((game) => (
              <li key={game.appId}>
                <Choice onClick={() => setPicked(game)}>
                  <GamePicture url={null} appId={game.appId} className="w-20 rounded-[3px]" />
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere">{game.name}</span>
                  <Icon name="next" className="text-text-subtle" />
                </Choice>
              </li>
            ))}
          </ul>
          {choices.length === 0 && !isFetching && (
            <p className="mt-3 text-small text-text-muted">
              {t(number && taken.has(number) ? 'Nw_Taken' : 'Nw_PasteLink')}
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}
