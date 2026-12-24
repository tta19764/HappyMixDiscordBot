import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  answerJoinRequest,
  type GroupPage,
  inviteToGroup,
  leaveGroup,
  removeGroupMember,
  repairGroupMember,
} from '@/api/generated';
import { everyone } from '@/groups/rules';
import { useGroupChange } from '../changes';
import { useServer, useText } from '../server';
import { type Action, Badge, Button, Confirm, Input, Menu, PersonRow, Section, Sheet, Txt } from '../ui';

export function Members({ group }: { group: GroupPage }) {
  const t = useText();
  const { server, person } = useServer();
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const path = { guildId: server.id, groupId: group.id };
  const answer = useGroupChange<{ memberId: string; approve: boolean }>({
    send: ({ memberId, approve }) =>
      answerJoinRequest({ path: { ...path, memberId }, body: { approve }, throwOnError: true }),
    done: ({ memberId, approve }) => t(approve ? 'Grp_DoneLetIn' : 'Grp_DoneRefused', person(memberId).name),
  });
  const takeBack = useGroupChange<string>({
    send: (memberId) => removeGroupMember({ path: { ...path, memberId }, throwOnError: true }),
    done: () => t('Grp_DoneInviteBack'),
  });
  const remove = useGroupChange<string>({
    send: (memberId) => removeGroupMember({ path: { ...path, memberId }, throwOnError: true }),
    done: (memberId) => t('Grp_DoneRemoved', person(memberId).name),
    after: () => setRemoving(undefined),
  });
  const repair = useGroupChange<string>({
    send: (memberId) => repairGroupMember({ path: { ...path, memberId }, throwOnError: true }),
    done: () => t('Grp_DoneRepair'),
  });
  const leave = useGroupChange({
    send: () => leaveGroup({ path, throwOnError: true }),
    done: () => t('Grp_DoneLeft', group.name),
    after: () => {
      setLeaving(false);
      router.replace('/groups');
    },
  });
  const actionsFor = (id: string): Action[] => [
    { label: t('Grp_RoleAgain'), icon: 'refresh', onPress: () => repair.mutate(id) },
    ...(id === group.organizerId
      ? []
      : [{ label: t('Grp_Remove'), icon: 'close' as const, danger: true, onPress: () => setRemoving(id) }]),
  ];
  return (
    <>
      {group.canManage && group.asking.length > 0 && (
        <Section title={t('Grp_AskingTitle')}>
          {group.asking.map((id) => (
            <View key={id} style={{ gap: 8 }}>
              <PersonRow id={id} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  kind="primary"
                  style={{ flex: 1 }}
                  disabled={answer.isPending}
                  onPress={() => answer.mutate({ memberId: id, approve: true })}
                >
                  {t('Grp_LetIn')}
                </Button>
                <Button
                  style={{ flex: 1 }}
                  disabled={answer.isPending}
                  onPress={() => answer.mutate({ memberId: id, approve: false })}
                >
                  {t('Needs_Decline')}
                </Button>
              </View>
            </View>
          ))}
        </Section>
      )}
      <Section title={t.count('Members', group.memberCount)}>
        {group.canManage && (
          <Button icon="plus" onPress={() => setInviting(true)}>
            {t('Grp_Invite')}
          </Button>
        )}
        {everyone(group).map((id) => {
          const playing = group.playing.find((play) => play.userId === id);
          const accounts = (group.linkedAccounts[id] ?? []).filter((account) => account !== id);
          return (
            <PersonRow
              key={id}
              id={id}
              note={[
                id === group.organizerId && t('Ev_Organizer'),
                playing && t('Grp_PlayingGame', playing.game),
                accounts.length > 0 && t('Grp_AlsoAs', accounts.map((account) => person(account).name).join(', ')),
              ]
                .filter(Boolean)
                .join(' · ')}
            >
              {group.canManage && <Menu label={t('Grp_ActionsFor', person(id).name)} actions={actionsFor(id)} />}
            </PersonRow>
          );
        })}
      </Section>
      {group.canManage && group.invited.length > 0 && (
        <Section title={t('Grp_Invited')} aside={<Badge>{group.invited.length}</Badge>}>
          {group.invited.map((id) => (
            <PersonRow key={id} id={id}>
              <Button disabled={takeBack.isPending} onPress={() => takeBack.mutate(id)}>
                {t('Grp_TakeBack')}
              </Button>
            </PersonRow>
          ))}
        </Section>
      )}
      {group.canLeave && (
        <Button kind="danger" icon="logout" onPress={() => setLeaving(true)}>
          {t('Grp_Leave')}
        </Button>
      )}
      {inviting && <Invite group={group} close={() => setInviting(false)} />}
      <Confirm
        open={removing !== undefined}
        close={() => setRemoving(undefined)}
        title={t('Grp_RemoveTitle', removing ? person(removing).name : '')}
        body={t('Grp_RemoveBody')}
        action={t('Grp_Remove')}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
      <Confirm
        open={leaving}
        close={() => setLeaving(false)}
        title={t('Grp_LeaveTitle', group.name)}
        body={t(group.open ? 'Grp_LeaveBodyOpen' : 'Grp_LeaveBody')}
        action={t('Grp_Leave')}
        busy={leave.isPending}
        onConfirm={() => leave.mutate()}
      />
    </>
  );
}

function Invite({ group, close }: { group: GroupPage; close: () => void }) {
  const t = useText();
  const { server, person, queries } = useServer();
  const { data: people } = useQuery(queries.people);
  const [text, setText] = useState('');
  const path = { guildId: server.id, groupId: group.id };
  const invite = useGroupChange<string>({
    send: (memberId) => inviteToGroup({ path, body: { memberId }, throwOnError: true }),
    done: (memberId) => t('Grp_DoneInvited', person(memberId).name),
    undo: (memberId) => () => removeGroupMember({ path: { ...path, memberId }, throwOnError: true }),
  });
  const here = new Set([...everyone(group), ...group.invited]);
  const search = text.trim().toLocaleLowerCase();
  const found = [...(people?.values() ?? [])]
    .filter(({ id, name }) => !here.has(id) && name.toLocaleLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Sheet open close={close} title={t('Grp_Invite')}>
      <Txt size="small" tone="muted">
        {t('Grp_InviteLead')}
      </Txt>
      <Input label={t('Plan_FindPeople')} value={text} onChangeText={setText} />
      {found.slice(0, 30).map(({ id }) => (
        <PersonRow key={id} id={id}>
          <Button disabled={invite.isPending} onPress={() => invite.mutate(id)}>
            {t('Grp_InviteGo')}
          </Button>
        </PersonRow>
      ))}
      {people && found.length === 0 && <Txt tone="muted">{t('Grp_InviteNobody')}</Txt>}
    </Sheet>
  );
}
