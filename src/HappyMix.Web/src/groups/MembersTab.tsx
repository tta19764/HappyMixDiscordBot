import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import {
  answerJoinRequest,
  type GroupPage as Group,
  inviteToGroup,
  leaveGroup,
  removeGroupMember,
  repairGroupMember,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, IconButton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { ActionMenu, Block, Confirm, useGroupChange } from './parts';

export const everyone = (group: Pick<Group, 'organizerId' | 'members'>) => [
  ...new Set([group.organizerId, ...group.members]),
];

export function MembersTab({ group }: { group: Group }) {
  const t = useText();
  const navigate = useNavigate();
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
    done: 'Grp_DoneInviteBack',
  });
  const remove = useGroupChange<string>({
    send: (memberId) => removeGroupMember({ path: { ...path, memberId }, throwOnError: true }),
    done: (memberId) => t('Grp_DoneRemoved', person(memberId).name),
    after: () => setRemoving(undefined),
  });
  const repair = useGroupChange<string>({
    send: (memberId) => repairGroupMember({ path: { ...path, memberId }, throwOnError: true }),
    done: 'Grp_DoneRepair',
  });
  const leave = useGroupChange({
    send: async () => {
      const result = await leaveGroup({ path, throwOnError: true });
      await navigate({ to: '/servers/$serverId/groups', params: { serverId: server.id } });
      return result;
    },
    done: () => t('Grp_DoneLeft', group.name),
  });
  const members = everyone(group);
  return (
    <div className="space-y-4">
      {group.canManage && group.asking.length > 0 && (
        <Block title={t('Grp_AskingTitle')}>
          <ul className="divide-y divide-border">
            {group.asking.map((id) => (
              <Row key={id} id={id}>
                <Button
                  variant="primary"
                  busy={answer.isPending}
                  onClick={() => answer.mutate({ memberId: id, approve: true })}
                >
                  {t('Grp_LetIn')}
                </Button>
                <Button busy={answer.isPending} onClick={() => answer.mutate({ memberId: id, approve: false })}>
                  {t('Needs_Decline')}
                </Button>
              </Row>
            ))}
          </ul>
        </Block>
      )}
      <Block
        title={t.count('Members', group.memberCount)}
        aside={
          group.canManage && (
            <Button onClick={() => setInviting(true)}>
              <Icon name="plus" />
              {t('Grp_Invite')}
            </Button>
          )
        }
      >
        <ul className="divide-y divide-border">
          {members.map((id) => {
            const playing = group.playing.find((play) => play.userId === id);
            const accounts = (group.linkedAccounts[id] ?? []).filter((account) => account !== id);
            const notes = [
              playing && t('Grp_PlayingGame', playing.game),
              accounts.length > 0 && t('Grp_AlsoAs', accounts.map((account) => person(account).name).join(', ')),
            ].filter(Boolean);
            return (
              <Row key={id} id={id} note={notes.join(' · ')}>
                {id === group.organizerId && <Badge>{t('Ev_Organizer')}</Badge>}
                {group.canManage && (
                  <ActionMenu
                    trigger={
                      <IconButton label={t('Grp_ActionsFor', person(id).name)} className="border-transparent">
                        <Icon name="more" />
                      </IconButton>
                    }
                    actions={[
                      { label: t('Grp_RoleAgain'), icon: 'refresh' as const, onSelect: () => repair.mutate(id) },
                      ...(id === group.organizerId
                        ? []
                        : [
                            {
                              label: t('Grp_Remove'),
                              icon: 'close' as const,
                              danger: true,
                              onSelect: () => setRemoving(id),
                            },
                          ]),
                    ]}
                  />
                )}
              </Row>
            );
          })}
        </ul>
      </Block>
      {group.canManage && group.invited.length > 0 && (
        <Block title={t('Grp_Invited')}>
          <ul className="divide-y divide-border">
            {group.invited.map((id) => (
              <Row key={id} id={id}>
                <Button busy={takeBack.isPending} onClick={() => takeBack.mutate(id)}>
                  {t('Grp_TakeBack')}
                </Button>
              </Row>
            ))}
          </ul>
        </Block>
      )}
      {group.canLeave && (
        <Button variant="quiet" onClick={() => setLeaving(true)}>
          <Icon name="logout" />
          {t('Grp_Leave')}
        </Button>
      )}
      <Invite group={group} open={inviting} close={() => setInviting(false)} />
      <Confirm
        open={removing !== undefined}
        close={() => setRemoving(undefined)}
        title={t('Grp_RemoveTitle', removing ? person(removing).name : '')}
        action={t('Grp_Remove')}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        <p>{t('Grp_RemoveBody')}</p>
      </Confirm>
      <Confirm
        open={leaving}
        close={() => setLeaving(false)}
        title={t('Grp_LeaveTitle', group.name)}
        action={t('Grp_Leave')}
        busy={leave.isPending}
        onConfirm={() => leave.mutate()}
      >
        <p>{t(group.open ? 'Grp_LeaveBodyOpen' : 'Grp_LeaveBody')}</p>
      </Confirm>
    </div>
  );
}

function Row({ id, note, children }: { id: string; note?: string; children: ReactNode }) {
  const t = useText();
  const { session, person } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <li className="flex min-h-14 flex-wrap items-center gap-3 py-2">
      <PersonButton id={id} className="group/person flex flex-1 basis-32 items-center gap-3">
        <Avatar id={id} name={name} url={avatarUrl} className="size-9" />
        <span className="min-w-0">
          <PersonName id={id} wrap className="block font-medium wrap-anywhere group-hover/person:underline">
            {id === session.userId && <span className="text-text-subtle"> ({t('Plan_You')})</span>}
          </PersonName>
          {note && <span className="block text-small text-text-subtle">{note}</span>}
        </span>
      </PersonButton>
      {children}
    </li>
  );
}

function Invite({ group, open, close }: { group: Group; open: boolean; close: () => void }) {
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
    .toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Grp_Invite')}
      description={t('Grp_InviteLead')}
    >
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('Plan_FindPeople')}
        placeholder={t('Plan_FindPeople')}
        className={inputClass}
      />
      <ul className="mt-3 divide-y divide-border">
        {found.slice(0, 50).map(({ id, name, avatarUrl }) => (
          <li key={id} className="flex min-h-14 items-center gap-3 py-2">
            <Avatar id={id} name={name} url={avatarUrl} />
            <PersonName id={id} className="flex-1 font-medium" />
            <Button
              aria-label={`${t('Grp_InviteGo')}: ${name}`}
              busy={invite.isPending && invite.variables === id}
              onClick={() => invite.mutate(id)}
            >
              {t('Grp_InviteGo')}
            </Button>
          </li>
        ))}
      </ul>
      {people && found.length === 0 && <p className="mt-4 text-text-muted">{t('Grp_InviteNobody')}</p>}
    </Sheet>
  );
}
