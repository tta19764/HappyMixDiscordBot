import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addGroupGame,
  answerGameSuggestion,
  type GamePreference,
  type GroupPage as Group,
  type GroupPageGame,
  markGroupGame,
  removeGroupGame,
  updateGroupGame,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, Card, IconButton } from '@/components/ui';
import type { TextKey } from '@/lib/i18n';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { ActionMenu, Block, useGroupChange } from './parts';
import { gameEntry } from './steam';

const marks: [GamePreference, TextKey][] = [
  ['want', 'Grp_Want'],
  ['can', 'Grp_Can'],
  ['wont', 'Grp_Wont'],
];

/** A member has one answer per game. */
export const marked = (game: GroupPageGame, me: string, mark: GamePreference): GroupPageGame => {
  const others = (ids: string[]) => ids.filter((id) => id !== me);
  const next = { ...game, want: others(game.want), can: others(game.can), wont: others(game.wont) };
  return { ...next, [mark]: [...next[mark], me] };
};

export function GamesTab({ group }: { group: Group }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [adding, setAdding] = useState(false);
  const path = { guildId: server.id, groupId: group.id };
  const answer = useGroupChange<{ id: string; accept: boolean }>({
    send: ({ id, accept }) =>
      answerGameSuggestion({ path: { ...path, suggestionId: id }, body: { accept }, throwOnError: true }),
    done: ({ accept }) => t(accept ? 'Grp_DoneGameAdded' : 'Grp_DoneDismissed'),
  });
  const add = useAddGame(group);
  const byWant = group.games.toSorted((a, b) => b.want.length - a.want.length || a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      {group.suggestions.length > 0 && (
        <Block title={t('Grp_Suggested')}>
          <ul className="divide-y divide-border">
            {group.suggestions.map((game) => (
              <li key={game.id} className="flex min-h-14 flex-wrap items-center gap-3 py-2">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-medium wrap-anywhere">{game.name}</span>
                  <span className="block text-small text-text-subtle">
                    {t('Grp_SuggestedBy', person(game.suggestedBy).name)} · {format.ago(game.at)}
                  </span>
                </span>
                {group.canManage && (
                  <>
                    <Button
                      variant="primary"
                      disabled={answer.isPending}
                      onClick={() => answer.mutate({ id: game.id, accept: true })}
                    >
                      {t('Grp_Add')}
                    </Button>
                    <Button disabled={answer.isPending} onClick={() => answer.mutate({ id: game.id, accept: false })}>
                      {t('Grp_Dismiss')}
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}
      <div className="flex items-center gap-3">
        <h2 className="flex-1 text-heading font-semibold">{t('Grp_WePlay')}</h2>
        {group.sharing && (
          <Button onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t(group.canManage ? 'Grp_AddGame' : 'Grp_SuggestGame')}
          </Button>
        )}
      </div>
      {byWant.length === 0 ? (
        <Empty title={t('Grp_NoGamesTitle')} body={t('Grp_NoGamesBody')} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))]">
          {byWant.map((game) => (
            <li key={game.id} className="flex min-w-0">
              <GameCard group={group} game={game} />
            </li>
          ))}
        </ul>
      )}
      {group.wanted.length > 0 && (
        <Block title={t('Grp_AlsoWanted')}>
          <ul className="divide-y divide-border">
            {group.wanted.map((game) => (
              <li key={game.name} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium wrap-anywhere">{game.name}</span>
                  <span className="block text-small text-text-subtle">
                    {format.list(game.want.map((id) => person(id).name))}
                  </span>
                </span>
                {group.sharing && (
                  <Button disabled={add.isPending} onClick={() => add.mutate(game)}>
                    {t(group.canManage ? 'Grp_Add' : 'Grp_Suggest')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}
      <AddGame group={group} open={adding} close={() => setAdding(false)} />
    </div>
  );
}

interface NewGame {
  name: string;
  provider?: string | null;
  externalId?: string | null;
}

function useAddGame(group: Group, after?: () => void) {
  const { server } = useServer();
  return useGroupChange<NewGame>({
    send: ({ name, provider, externalId }) =>
      addGroupGame({
        path: { guildId: server.id, groupId: group.id },
        body: { ...gameEntry(name), provider: provider ?? null, externalId: externalId ?? null },
        throwOnError: true,
      }),
    done: group.canManage ? 'Grp_DoneGameAdded' : 'Grp_DoneSuggested',
    after,
  });
}

function GameCard({ group, game }: { group: Group; game: GroupPageGame }) {
  const t = useText();
  const { server, session, person, format, queries } = useServer();
  const [editing, setEditing] = useState(false);
  const path = { guildId: server.id, groupId: group.id, gameId: game.id };
  const mine = marks.find(([mark]) => game[mark].includes(session.userId))?.[0];
  const { queryKey } = queries.group(group.id);
  const mark = useGroupChange<GamePreference>({
    send: (value) => markGroupGame({ path, body: { mark: value }, throwOnError: true }),
    show: (value, set) =>
      set({ queryKey }, (page) => ({
        ...page,
        games: page.games.map((item) => (item.id === game.id ? marked(item, session.userId, value) : item)),
      })),
  });
  const remove = useGroupChange({
    send: () => removeGroupGame({ path, throwOnError: true }),
    done: () => t('Grp_DoneGameRemoved', game.name),
    undo: () => () =>
      addGroupGame({
        path,
        body: { name: game.name, steam: null, provider: game.provider, externalId: game.externalId },
        throwOnError: true,
      }),
  });
  return (
    <Card className="flex w-full flex-col p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded-control bg-surface-2 text-text-subtle">
          {game.imageUrl ? (
            <img src={game.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <Icon name="games" />
          )}
        </span>
        <h3 className="min-w-0 flex-1 pt-1 font-semibold wrap-anywhere">
          {game.url ? (
            <a href={game.url} target="_blank" rel="noreferrer" className="hover:underline">
              {game.name}
            </a>
          ) : (
            game.name
          )}
        </h3>
        {group.canManage && (
          <ActionMenu
            trigger={
              <IconButton label={t('Grp_ActionsFor', game.name)} className="-mt-1 -mr-1 border-transparent">
                <Icon name="more" />
              </IconButton>
            }
            actions={[
              { label: t('Grp_EditGame'), icon: 'pencil', onSelect: () => setEditing(true) },
              { label: t('Hours_Remove'), icon: 'close', danger: true, onSelect: () => remove.mutate() },
            ]}
          />
        )}
      </div>
      {group.sharing && (
        <Segments
          label={game.name}
          fill
          value={mine}
          onChange={(value) => mark.mutate(value)}
          className="mt-3"
          options={marks.map(([value, label]) => ({
            value,
            label: (
              <>
                {t(label)} <b className="font-semibold">{game[value].length}</b>
              </>
            ),
          }))}
        />
      )}
      <p className="mt-3 text-small text-text-subtle">
        {game.want.length > 0
          ? t('Grp_WantIt', format.list(game.want.map((id) => person(id).name)))
          : t(game.can.length + game.wont.length > 0 ? 'Grp_NobodyWants' : 'Grp_NobodyAnswered')}
      </p>
      <EditGame game={game} path={path} open={editing} close={() => setEditing(false)} />
    </Card>
  );
}

function EditGame({
  game,
  path,
  open,
  close,
}: {
  game: GroupPageGame;
  path: { guildId: string; groupId: string; gameId: string };
  open: boolean;
  close: () => void;
}) {
  const t = useText();
  const [name, setName] = useState(game.name);
  const [steam, setSteam] = useState(game.provider === 'steam' ? (game.externalId ?? '') : '');
  const save = useGroupChange({
    send: () =>
      updateGroupGame({
        path,
        body: { name: name.trim(), steam: steam.trim() || null, provider: null, externalId: null },
        throwOnError: true,
      }),
    done: 'Plan_Saved',
    after: close,
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Grp_EditGame')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          disabled={!name.trim() || save.isPending}
          onClick={() => save.mutate()}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <div className="space-y-5">
        <Field label={t('Start_GameName')}>
          <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} className={inputClass} />
        </Field>
        <Field label={t('Grp_Steam')} hint={t('Grp_SteamHint')}>
          <input value={steam} onChange={(event) => setSteam(event.target.value)} className={inputClass} />
        </Field>
      </div>
    </Sheet>
  );
}

function AddGame({ group, open, close }: { group: Group; open: boolean; close: () => void }) {
  const t = useText();
  const { queries } = useServer();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 300);
  const entry = gameEntry(search);
  const { data: found, isFetching } = useQuery({
    ...queries.media('game', search),
    enabled: open && search.length > 1 && !entry.steam,
  });
  const add = useAddGame(group, () => {
    setText('');
    close();
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t(group.canManage ? 'Grp_AddGame' : 'Grp_SuggestGame')}
      description={group.canManage ? undefined : t('Grp_SuggestLead')}
    >
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('Grp_FindGame')}
        placeholder={t('Grp_FindGame')}
        className={inputClass}
      />
      <ul className="mt-3 divide-y divide-border" aria-busy={isFetching}>
        {found?.map((game) => (
          <li key={`${game.source}-${game.externalId}`} className="flex min-h-14 items-center gap-3 py-2">
            <span className="h-12 w-9 shrink-0 overflow-hidden rounded-[3px] bg-surface-2">
              {game.imageUrl && <img src={game.imageUrl} alt="" loading="lazy" className="size-full object-cover" />}
            </span>
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">
              {game.title} {game.year && <span className="text-text-subtle">{game.year}</span>}
            </span>
            <Button
              aria-label={`${t('Grp_Add')}: ${game.title}`}
              disabled={add.isPending}
              onClick={() => add.mutate({ name: game.title, provider: game.source, externalId: game.externalId })}
            >
              {t(group.canManage ? 'Grp_Add' : 'Grp_Suggest')}
            </Button>
          </li>
        ))}
      </ul>
      {search && (
        <Button className="mt-3 w-full" disabled={add.isPending} onClick={() => add.mutate({ name: search })}>
          <Icon name="plus" />
          <span className="truncate">{t('Grp_AddAs', entry.name)}</span>
        </Button>
      )}
    </Sheet>
  );
}
