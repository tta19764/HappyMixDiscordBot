import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import {
  addGroupGame,
  answerGameSuggestion,
  type GamePreference,
  type GroupPage,
  type GroupPageGame,
  markGroupGame,
  removeGroupGame,
  updateGroupGame,
} from '@/api/generated';
import { marked } from '@/groups/rules';
import { gameEntry } from '@/groups/steam';
import { useGroupChange } from '../changes';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { useColors } from '../theme';
import { Button, Card, Empty, Icon, Input, Menu, Section, Segments, Sheet, Txt } from '../ui';
import { useDebounced } from '../useDebounced';

const marks: [GamePreference, TextKey][] = [
  ['want', 'Grp_Want'],
  ['can', 'Grp_Can'],
  ['wont', 'Grp_Wont'],
];

export function Poster({ url, height = 56 }: { url: string | null; height?: number }) {
  const colors = useColors();
  const shape = { width: height * 0.7, height, borderRadius: 6, backgroundColor: colors.surface2 };
  return url ? (
    <Image source={url} style={shape} contentFit="cover" accessible={false} />
  ) : (
    <View style={[shape, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name="games" color={colors.subtle} />
    </View>
  );
}

export function Games({ group }: { group: GroupPage }) {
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
  const byWant = [...group.games].sort((a, b) => b.want.length - a.want.length || a.name.localeCompare(b.name));
  return (
    <>
      {group.suggestions.length > 0 && (
        <Section title={t('Grp_Suggested')}>
          {group.suggestions.map((game) => (
            <View key={game.id} style={{ gap: 8 }}>
              <View>
                <Txt bold>{game.name}</Txt>
                <Txt size="small" tone="subtle">
                  {`${t('Grp_SuggestedBy', person(game.suggestedBy).name)} · ${format.ago(game.at)}`}
                </Txt>
              </View>
              {group.canManage && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    kind="primary"
                    style={{ flex: 1 }}
                    disabled={answer.isPending}
                    onPress={() => answer.mutate({ id: game.id, accept: true })}
                  >
                    {t('Grp_Add')}
                  </Button>
                  <Button
                    style={{ flex: 1 }}
                    disabled={answer.isPending}
                    onPress={() => answer.mutate({ id: game.id, accept: false })}
                  >
                    {t('Grp_Dismiss')}
                  </Button>
                </View>
              )}
            </View>
          ))}
        </Section>
      )}
      <Txt size="heading">{t('Grp_WePlay')}</Txt>
      {group.sharing && (
        <Button icon="plus" onPress={() => setAdding(true)}>
          {t(group.canManage ? 'Grp_AddGame' : 'Grp_SuggestGame')}
        </Button>
      )}
      {byWant.length === 0 ? (
        <Empty title={t('Grp_NoGamesTitle')} body={t('Grp_NoGamesBody')} />
      ) : (
        byWant.map((game) => <GameCard key={game.id} group={group} game={game} />)
      )}
      {group.wanted.length > 0 && (
        <Section title={t('Grp_AlsoWanted')}>
          {group.wanted.map((game) => (
            <View key={game.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Txt bold>{game.name}</Txt>
                <Txt size="small" tone="subtle">
                  {game.want.map((id) => person(id).name).join(', ')}
                </Txt>
              </View>
              {group.sharing && (
                <Button disabled={add.isPending} onPress={() => add.mutate(game)}>
                  {t(group.canManage ? 'Grp_Add' : 'Grp_Suggest')}
                </Button>
              )}
            </View>
          ))}
        </Section>
      )}
      {adding && <AddGame group={group} close={() => setAdding(false)} />}
    </>
  );
}

interface NewGame {
  name: string;
  provider?: string | null;
  externalId?: string | null;
}

function useAddGame(group: GroupPage, after?: () => void) {
  const t = useText();
  const { server } = useServer();
  return useGroupChange<NewGame>({
    send: ({ name, provider, externalId }) =>
      addGroupGame({
        path: { guildId: server.id, groupId: group.id },
        body: { ...gameEntry(name), provider: provider ?? null, externalId: externalId ?? null },
        throwOnError: true,
      }),
    done: () => t(group.canManage ? 'Grp_DoneGameAdded' : 'Grp_DoneSuggested'),
    after,
  });
}

function GameCard({ group, game }: { group: GroupPage; game: GroupPageGame }) {
  const t = useText();
  const { server, session, person, queries } = useServer();
  const path = { guildId: server.id, groupId: group.id, gameId: game.id };
  const [editing, setEditing] = useState(false);
  const mine = marks.find(([mark]) => game[mark].includes(session.userId))?.[0];
  const mark = useGroupChange<GamePreference>({
    send: (value) => markGroupGame({ path, body: { mark: value }, throwOnError: true }),
    show: (value, set) =>
      set(queries.group(group.id), (page) => ({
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
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Poster url={game.imageUrl} />
        <Txt bold style={{ flex: 1 }}>
          {game.name}
        </Txt>
        {group.canManage && (
          <Menu
            label={t('Grp_ActionsFor', game.name)}
            actions={[
              { label: t('Grp_EditGame'), icon: 'pencil', onPress: () => setEditing(true) },
              { label: t('Hours_Remove'), icon: 'close', danger: true, onPress: () => remove.mutate() },
            ]}
          />
        )}
      </View>
      {editing && <EditGame path={path} game={game} close={() => setEditing(false)} />}
      {group.sharing && (
        <Segments
          value={mine}
          onChange={(value) => mark.mutate(value)}
          options={marks.map(([value, label]) => ({ value, label: `${t(label)} ${game[value].length}` }))}
        />
      )}
      <Txt size="small" tone="subtle">
        {game.want.length > 0
          ? t('Grp_WantIt', game.want.map((id) => person(id).name).join(', '))
          : t(game.can.length + game.wont.length > 0 ? 'Grp_NobodyWants' : 'Grp_NobodyAnswered')}
      </Txt>
    </Card>
  );
}

function EditGame({
  path,
  game,
  close,
}: {
  path: { guildId: string; groupId: string; gameId: string };
  game: GroupPageGame;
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
    done: () => t('Plan_Saved'),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Grp_EditGame')}>
      <Input label={t('Start_GameName')} value={name} maxLength={80} onChangeText={setName} />
      <Input
        label={t('Grp_Steam')}
        hint={t('Grp_SteamHint')}
        value={steam}
        onChangeText={setSteam}
        autoCapitalize="none"
      />
      <Button kind="primary" busy={save.isPending} disabled={!name.trim()} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}

function AddGame({ group, close }: { group: GroupPage; close: () => void }) {
  const t = useText();
  const { queries } = useServer();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const entry = gameEntry(search);
  const { data: found } = useQuery({
    ...queries.media('game', search),
    enabled: search.length > 1 && !entry.steam,
  });
  const add = useAddGame(group, close);
  return (
    <Sheet open close={close} title={t(group.canManage ? 'Grp_AddGame' : 'Grp_SuggestGame')}>
      {!group.canManage && (
        <Txt size="small" tone="muted">
          {t('Grp_SuggestLead')}
        </Txt>
      )}
      <Input label={t('Grp_FindGame')} value={text} onChangeText={setText} />
      {found?.map((game) => (
        <View key={`${game.source}-${game.externalId}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Poster url={game.imageUrl} />
          <Txt style={{ flex: 1 }}>{[game.title, game.year].filter(Boolean).join(' · ')}</Txt>
          <Button
            disabled={add.isPending}
            onPress={() => add.mutate({ name: game.title, provider: game.source, externalId: game.externalId })}
          >
            {t(group.canManage ? 'Grp_Add' : 'Grp_Suggest')}
          </Button>
        </View>
      ))}
      {search !== '' && (
        <Button icon="plus" busy={add.isPending} onPress={() => add.mutate({ name: search })}>
          {t('Grp_AddAs', entry.name)}
        </Button>
      )}
    </Sheet>
  );
}
