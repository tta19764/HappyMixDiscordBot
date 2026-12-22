import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  addMyGame,
  type GamePreference,
  importMyGames,
  type MyGame,
  type MyGameList,
  markMyGame,
  removeMyGame,
  restoreMyGame,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, Card, IconButton, LinkButton } from '@/components/ui';
import { gameEntry } from '@/groups/steam';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { GamePicture } from './GamePicture';
import { marks, pick, type Sort, sorts } from './list';

const markNames = { want: 'Grp_Want', can: 'Grp_Can', wont: 'Grp_Wont' } as const;
const pressed: Record<GamePreference, string> = {
  want: 'aria-pressed:border-mint aria-pressed:bg-mint-tint aria-pressed:text-mint',
  can: 'aria-pressed:border-c-sky aria-pressed:bg-inherit-tint aria-pressed:text-inherit',
  wont: 'aria-pressed:border-border-hover aria-pressed:bg-surface-2 aria-pressed:text-text',
};
/** What shows someone's games elsewhere. */
export const touched = [['my-games'], ['members'], ['groups'], ['profiles'], ['home']];
const page = 48;

export function ListTab() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.myGames)} skeleton="h-120">
      {(list) => <List list={list} />}
    </Loaded>
  );
}

function List({ list }: { list: MyGameList }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const [mark, setMark] = useState<GamePreference | 'all'>('all');
  const [sort, setSort] = useState<Sort>('mark');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(page);
  const [adding, setAdding] = useState(false);
  const path = { guildId: server.id };
  const send = (key: string, preference: GamePreference) =>
    markMyGame({ path, body: { key, preference }, throwOnError: true });
  const change = useChange<{ game: MyGame; preference: GamePreference }>({
    refresh: touched,
    send: ({ game, preference }) => send(game.key, preference),
    show: ({ game, preference }, set) =>
      set(queries.myGames, (all) => ({
        ...all,
        games: all.games.map((item) => (item.key === game.key ? { ...item, preference } : item)),
      })),
    // Under a filter the game leaves the page, so it says where it went.
    done: mark === 'all' ? undefined : ({ game, preference }) => t('Mg_Marked', game.name, t(markNames[preference])),
    undo:
      ({ game }) =>
      () =>
        send(game.key, game.preference),
  });
  const remove = useChange<MyGame>({
    refresh: touched,
    send: ({ key }) => removeMyGame({ path, body: { key }, throwOnError: true }),
    show: (game, set) =>
      set(queries.myGames, (all) => ({ ...all, games: all.games.filter((item) => item.key !== game.key) })),
    done: (game) => t('Mg_Removed', game.name),
    undo:
      ({ key }) =>
      () =>
        restoreMyGame({ path, body: { key }, throwOnError: true }),
  });
  const read = useChange({
    refresh: touched,
    send: async () => {
      const { data } = await importMyGames({ path, throwOnError: true });
      toast.success(t('Mg_Imported', data.added, data.updated));
    },
  });
  const found = pick(list.games, mark, text, sort);
  const add = (
    <Button variant="primary" onClick={() => setAdding(true)}>
      <Icon name="plus" />
      {t('Mg_AddTitle')}
    </Button>
  );
  const counts = Map.groupBy(list.games, (game) => game.preference);
  return (
    <>
      {!list.steamLinked ? (
        <Card className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="font-semibold">{t('Mg_LinkTitle')}</h2>
            <p className="text-small text-text-muted">{t('Mg_LinkBody')}</p>
          </div>
          <LinkButton href={`/app/servers/${server.id}/my-games/accounts`} className="max-md:w-full">
            <Icon name="links" />
            {t('Mg_LinkSteam')}
          </LinkButton>
        </Card>
      ) : null}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        {add}
        {list.steamLinked && list.canImport && (
          <Button disabled={read.isPending} onClick={() => read.mutate()}>
            <Icon name="refresh" className={cn(read.isPending && 'motion-safe:animate-spin')} />
            {t(read.isPending ? 'Mg_Importing' : 'Mg_Import')}
          </Button>
        )}
        {list.importedAt && (
          <span className="text-small text-text-subtle">{t('Mg_ImportedAt', format.ago(list.importedAt))}</span>
        )}
      </div>
      {list.games.length === 0 ? (
        <Empty title={t('Mg_EmptyTitle')} body={t('Mg_EmptyBody')} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Segments
              label={t('Ev_Show')}
              value={mark}
              onChange={(next) => {
                setMark(next);
                setShown(page);
              }}
              options={(['all', ...marks] as const).map((value) => ({
                value,
                label: (
                  <>
                    {t(value === 'all' ? 'Mg_All' : markNames[value])}
                    <span className="font-normal text-text-subtle">
                      {format.number(value === 'all' ? list.games.length : (counts.get(value)?.length ?? 0))}
                    </span>
                  </>
                ),
              }))}
            />
            <div className="flex min-w-0 flex-1 basis-72 gap-3 md:justify-end">
              <input
                type="search"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setShown(page);
                }}
                aria-label={t('Ppl_FindGame')}
                placeholder={t('Ppl_FindGame')}
                className={cn(inputClass, 'md:max-w-72')}
              />
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                aria-label={t('Mg_Sort')}
                className={cn(inputClass, 'w-auto max-w-44 shrink-0')}
              >
                {sorts.map((value) => (
                  <option key={value} value={value}>
                    {t(`Mg_Sort_${value}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {found.length === 0 ? (
            <Empty title={t('Mg_NoneFound')} />
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] md:gap-4">
              {found.slice(0, shown).map((game) => (
                <li key={game.key} className="flex min-w-0">
                  <GameCard
                    game={game}
                    onMark={(preference) => change.mutate({ game, preference })}
                    onRemove={() => remove.mutate(game)}
                  />
                </li>
              ))}
            </ul>
          )}
          {found.length > shown && (
            <Button className="mt-4 w-full" onClick={() => setShown(shown + page)}>
              {t('Mg_More')}
              <span className="font-normal text-text-subtle">{format.number(found.length - shown)}</span>
            </Button>
          )}
        </>
      )}
      <AddGame open={adding} close={() => setAdding(false)} />
    </>
  );
}

function GameCard({
  game,
  onMark,
  onRemove,
}: {
  game: MyGame;
  onMark: (preference: GamePreference) => void;
  onRemove: () => void;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card className="flex w-full flex-col overflow-hidden">
      <div className="flex flex-1 max-md:items-center max-md:gap-3 max-md:p-3 max-md:pb-0 md:flex-col">
        <GamePicture
          url={game.imageUrl}
          appId={game.appId}
          className={cn('w-28 max-md:rounded-control md:w-full', game.preference === 'wont' && 'opacity-50 grayscale')}
        />
        <div className="flex min-w-0 flex-1 items-start gap-2 md:w-full md:px-3 md:pt-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold wrap-anywhere">
              {game.url ? (
                <a href={game.url} target="_blank" rel="noreferrer" className="hover:underline">
                  {game.name}
                </a>
              ) : (
                game.name
              )}
            </h2>
            <p className="text-small text-text-subtle">
              {game.playedMinutes
                ? t('Mg_Played', format.played(game.playedMinutes))
                : t(game.fromSteam ? 'Mg_NotPlayed' : 'Mg_ByHand')}
            </p>
            {!!game.recentMinutes && (
              <p className="text-small text-mint">{t('Mg_Recent', format.played(game.recentMinutes))}</p>
            )}
          </div>
          <IconButton
            label={t('Mg_Remove', game.name)}
            onClick={onRemove}
            className="size-8 border-transparent text-text-subtle"
          >
            <Icon name="close" />
          </IconButton>
        </div>
      </div>
      <Marks label={t('Mg_Mark', game.name)} value={game.preference} onChange={onMark} className="p-3" />
    </Card>
  );
}

/** Three answers over the whole width. */
function Marks({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: GamePreference;
  onChange: (value: GamePreference) => void;
  className?: string;
}) {
  const t = useText();
  return (
    <fieldset aria-label={label} className={cn('grid min-w-0 grid-cols-3 gap-1.5', className)}>
      {marks.map((mark) => (
        <button
          key={mark}
          type="button"
          aria-pressed={value === mark}
          onClick={() => value !== mark && onChange(mark)}
          className={cn(
            'min-h-8.5 rounded-control border border-border px-1 text-small font-medium text-text-muted transition-colors duration-120 hover:border-border-hover hover:text-text max-md:min-h-11',
            pressed[mark],
          )}
        >
          {t(markNames[mark])}
        </button>
      ))}
    </fieldset>
  );
}

function AddGame({ open, close }: { open: boolean; close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const [text, setText] = useState('');
  const [mark, setMark] = useState<GamePreference>('want');
  const search = useDebounced(text.trim(), 300);
  const entry = gameEntry(search);
  const { data: found, isFetching } = useQuery({
    ...queries.media('game', search),
    enabled: open && search.length > 1 && !entry.steam,
  });
  const add = useChange<{ name: string; steam?: string | null; source?: string; externalId?: string }>({
    refresh: touched,
    send: (game) =>
      addMyGame({ path: { guildId: server.id }, body: { ...game, preference: mark }, throwOnError: true }),
    done: ({ name }) => t('Mg_Added', name),
    after: () => setText(''),
  });
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()} title={t('Mg_AddTitle')} description={t('Mg_AddLead')}>
      <p className="mb-1.5 text-small font-medium">{t('Mg_AddMark')}</p>
      <Marks label={t('Mg_AddMark')} value={mark} onChange={setMark} className="mb-4" />
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('Grp_FindGame')}
        placeholder={t('Grp_FindGame')}
        className={inputClass}
      />
      <ul className="mt-3 space-y-2" aria-busy={isFetching}>
        {found?.map((game) => (
          <li key={`${game.source}-${game.externalId}`}>
            <button
              type="button"
              disabled={add.isPending}
              onClick={() =>
                add.mutate({
                  name: game.title,
                  source: game.source ?? undefined,
                  externalId: game.externalId ?? undefined,
                })
              }
              className="icon-host flex min-h-14 w-full items-center gap-3 rounded-control border border-border px-3 py-2 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover disabled:opacity-45"
            >
              <span className="h-12 w-9 shrink-0 overflow-hidden rounded-[3px] bg-surface-2">
                {game.imageUrl && <img src={game.imageUrl} alt="" loading="lazy" className="size-full object-cover" />}
              </span>
              <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                {game.title} {game.year && <span className="text-text-subtle">{game.year}</span>}
              </span>
              <Icon name="plus" className="text-text-muted" />
            </button>
          </li>
        ))}
      </ul>
      {search && (
        <Button className="mt-3 w-full" disabled={add.isPending} onClick={() => add.mutate(entry)}>
          <Icon name="plus" />
          <span className="truncate">{t('Grp_AddAs', entry.name)}</span>
        </Button>
      )}
    </Sheet>
  );
}
