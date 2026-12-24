import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { answerGroupInvitation, createGroup, type GroupCard, repairAllGroupRoles } from '@/api/generated';
import { findGroups, type GroupView, groupViews, isMine } from '@/groups/rules';
import { gameEntry } from '@/groups/steam';
import { useGroupChange } from '../../src/changes';
import { Cover, GroupTile, JoinButton, Tags } from '../../src/group/parts';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  Avatars,
  BackButton,
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Loaded,
  Menu,
  Screen,
  Segments,
  Sheet,
  Toggle,
  Txt,
} from '../../src/ui';

const names = { mine: 'Grp_Mine', open: 'Grp_OpenOnes', all: 'Ev_All' } as const;

export default function Groups() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.groupList);
  const [text, setText] = useState('');
  const [asked, setAsked] = useState<GroupView>();
  const { new: asksNew } = useLocalSearchParams<{ new?: string }>();
  const [starting, setStarting] = useState(asksNew === '1');
  const repair = useGroupChange({
    send: () => repairAllGroupRoles({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Grp_DoneRepairAll'),
  });
  // Someone without groups sees the ones they can join.
  const view = asked ?? (query.data?.groups.some(isMine) === false ? 'open' : 'mine');
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Txt size="title" style={{ flex: 1 }}>
          {t('Area_Groups')}
        </Txt>
        {query.data?.canModerate && (
          <Menu
            label={t('Area_More')}
            actions={[{ label: t('Grp_RepairAll'), icon: 'refresh', onPress: () => repair.mutate() }]}
          />
        )}
      </View>
      <Loaded query={query}>
        {({ groups, canCreate }) => {
          const found = findGroups(groups, view, text);
          return (
            <>
              {groups
                .filter((group) => group.relation === 'invited')
                .map((group) => (
                  <Invitation key={group.id} group={group} />
                ))}
              {canCreate && (
                <Button icon="plus" onPress={() => setStarting(true)}>
                  {t('Action_NewGroup')}
                </Button>
              )}
              <Segments
                value={view}
                onChange={setAsked}
                options={groupViews.map((value) => ({ value, label: t(names[value]) }))}
              />
              <Input label={t('Grp_Find')} value={text} onChangeText={setText} />
              {found.length === 0 ? (
                <Empty title={t('Grp_NoneTitle')} body={t('Grp_NoneBody')} />
              ) : (
                found.map((group) => <Group key={group.id} group={group} />)
              )}
            </>
          );
        }}
      </Loaded>
      {starting && <NewGroup close={() => setStarting(false)} />}
    </Screen>
  );
}

function Invitation({ group }: { group: GroupCard }) {
  const t = useText();
  const { server, person } = useServer();
  const colors = useColors();
  const answer = useGroupChange<boolean>({
    send: (accept) =>
      answerGroupInvitation({ path: { guildId: server.id, groupId: group.id }, body: { accept }, throwOnError: true }),
    done: (accept) => t(accept ? 'Grp_DoneJoined' : 'Grp_DoneDeclined', group.name),
  });
  return (
    <Card style={{ gap: 12, borderColor: colors.brand }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <GroupTile group={group} />
        <View style={{ flex: 1 }}>
          <Txt bold>{t('Grp_InvitesYou', person(group.organizerId).name, group.name)}</Txt>
          <Txt size="small" tone="muted">
            {[group.description, t.count('Members', group.memberCount)].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="primary" style={{ flex: 1 }} disabled={answer.isPending} onPress={() => answer.mutate(true)}>
          {t('Needs_Accept')}
        </Button>
        <Button style={{ flex: 1 }} disabled={answer.isPending} onPress={() => answer.mutate(false)}>
          {t('Needs_Decline')}
        </Button>
      </View>
    </Card>
  );
}

function Group({ group }: { group: GroupCard }) {
  const t = useText();
  const { format } = useServer();
  const mine = isMine(group);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
      >
        <Cover group={group} height={80} />
        <View style={{ padding: 16, gap: 8 }}>
          <Txt size="heading">{group.name}</Txt>
          {group.description && (
            <Txt tone="muted" lines={2}>
              {group.description}
            </Txt>
          )}
          <Tags tags={group.tags} />
          {group.playing > 0 && (
            <Txt size="small" tone="mint">
              {t.count('Grp_Playing', group.playing)}
            </Txt>
          )}
          {group.eventTitle && group.eventStart ? (
            <Txt size="small">
              {`${group.eventTitle}, ${format.day(group.eventStart)} ${format.time(group.eventStart)}`}
            </Txt>
          ) : (
            mine && (
              <Txt size="small" tone="subtle">
                {t('Next_Empty')}
              </Txt>
            )
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            {group.members.length > 0 ? (
              <Avatars ids={group.members} />
            ) : (
              <Txt size="small" tone="subtle">
                {t.count('Members', group.memberCount)}
              </Txt>
            )}
            {group.asking > 0 ? (
              <Badge tone="warn">{t.count('Grp_Asking', group.asking)}</Badge>
            ) : (
              group.relation === 'organizer' && <Badge>{t('Ev_YouOrganize')}</Badge>
            )}
          </View>
        </View>
      </Pressable>
      {!mine && (
        <View style={{ padding: 16, paddingTop: 0 }}>
          <JoinButton group={group} />
        </View>
      )}
    </Card>
  );
}

function NewGroup({ close }: { close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [game, setGame] = useState('');
  const [open, setOpen] = useState(false);
  const create = useGroupChange({
    send: async () => {
      const entry = gameEntry(game);
      const result = await createGroup({
        path: { guildId: server.id },
        body: {
          name: name.trim(),
          description: description.trim() || null,
          game: entry.name || null,
          steam: entry.steam,
          open,
        },
        throwOnError: true,
      });
      close();
      if (result.data.groupId) router.push({ pathname: '/group/[id]', params: { id: result.data.groupId } });
      return result;
    },
    done: () => t('Grp_DoneCreated'),
  });
  return (
    <Sheet open close={close} title={t('Action_NewGroup')}>
      <Input
        label={t('Grp_Name')}
        hint={t('Grp_NameHint')}
        value={name}
        onChangeText={setName}
        maxLength={40}
        placeholder={t('Grp_NameExample')}
      />
      <Input
        label={t('Grp_About')}
        value={description}
        onChangeText={setDescription}
        maxLength={200}
        multiline
        placeholder={t('New_Optional')}
      />
      <Input
        label={t('Grp_FirstGame')}
        value={game}
        onChangeText={setGame}
        maxLength={200}
        placeholder={t('Start_GameExample')}
      />
      <Toggle label={t('Grp_CanAsk')} hint={t('Grp_CanAskNew')} value={open} onChange={setOpen} />
      <Button kind="primary" busy={create.isPending} disabled={!name.trim()} onPress={() => create.mutate()}>
        {t('Grp_Create')}
      </Button>
    </Sheet>
  );
}
