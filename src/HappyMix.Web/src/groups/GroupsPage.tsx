import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import {
  answerGroupInvitation,
  askToJoinGroup,
  createGroup,
  type GroupCard as Group,
  repairAllGroupRoles,
  takeBackGroupRequest,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { colorOf } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Avatars, Empty, Field, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { ActionMenu, Toggle, useGroupChange } from './parts';
import { gameEntry } from './steam';
import { GroupTile, groupHref, groupImage } from './tile';

export const groupViews = ['mine', 'open', 'all'] as const;
export type GroupView = (typeof groupViews)[number];
const viewNames: Record<GroupView, TextKey> = { mine: 'Grp_Mine', open: 'Grp_OpenOnes', all: 'Ev_All' };

export const isMine = (group: Pick<Group, 'relation'>) => group.relation === 'member' || group.relation === 'organizer';

export function findGroups(groups: Group[], view: GroupView, text: string) {
  const search = text.trim().toLocaleLowerCase();
  return groups.filter(
    (group) =>
      group.relation !== 'invited' &&
      (view === 'all' || (view === 'mine' ? isMine(group) : group.open && !isMine(group))) &&
      [group.name, group.description, ...group.tags, ...group.games].join('\n').toLocaleLowerCase().includes(search),
  );
}

export function GroupsPage({ view: asked, starting }: { view: GroupView | undefined; starting: boolean }) {
  const t = useText();
  const navigate = useNavigate();
  const { server, queries } = useServer();
  const query = useQuery(queries.groupList);
  const [text, setText] = useState('');
  // Someone without groups sees the ones they can join.
  const view = asked ?? (query.data?.groups.some(isMine) === false ? 'open' : 'mine');
  const go = (search: { view?: GroupView; new?: number }) =>
    void navigate({
      to: '/servers/$serverId/groups',
      params: { serverId: server.id },
      search: { view: asked, ...search },
      replace: true,
    });
  const repair = useGroupChange({
    send: () => repairAllGroupRoles({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Grp_DoneRepairAll',
  });
  return (
    <>
      <header className="mb-5 flex min-h-11 items-center gap-3">
        <h1 className="flex-1 text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Area_Groups')}</h1>
        {query.data?.canModerate && (
          <ActionMenu
            trigger={
              <IconButton label={t('Area_More')}>
                <Icon name="more" />
              </IconButton>
            }
            actions={[{ label: t('Grp_RepairAll'), icon: 'refresh', onSelect: () => repair.mutate() }]}
          />
        )}
        {query.data?.canCreate && (
          <Button variant="primary" onClick={() => go({ new: 1 })}>
            <Icon name="plus" />
            {t('Action_NewGroup')}
          </Button>
        )}
      </header>
      <Loaded query={query} skeleton="h-96">
        {({ groups }) => {
          const found = findGroups(groups, view, text);
          return (
            <>
              {groups
                .filter((group) => group.relation === 'invited')
                .map((group) => (
                  <Invitation key={group.id} group={group} />
                ))}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Segments
                  label={t('Ev_Show')}
                  value={view}
                  onChange={(next) => go({ view: next })}
                  options={groupViews.map((value) => ({ value, label: t(viewNames[value]) }))}
                />
                <input
                  type="search"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  aria-label={t('Grp_Find')}
                  placeholder={t('Grp_Find')}
                  className={cn(inputClass, 'md:ml-auto md:max-w-72')}
                />
              </div>
              {found.length === 0 ? (
                <Empty title={t('Grp_NoneTitle')} body={t('Grp_NoneBody')} />
              ) : (
                <ul className="grid gap-4 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
                  {found.map((group) => (
                    <li key={group.id} className="page-in flex min-w-0">
                      <GroupCard group={group} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loaded>
      <NewGroup open={starting} close={() => go({ new: undefined })} />
    </>
  );
}

function Invitation({ group }: { group: Group }) {
  const t = useText();
  const { server, person } = useServer();
  const answer = useGroupChange<boolean>({
    send: (accept) =>
      answerGroupInvitation({ path: { guildId: server.id, groupId: group.id }, body: { accept }, throwOnError: true }),
    done: (accept) => t(accept ? 'Grp_DoneJoined' : 'Grp_DoneDeclined', group.name),
  });
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-4 border-brand p-4">
      <GroupTile server={server.id} group={group} className="size-11" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-semibold">{t('Grp_InvitesYou', person(group.organizerId).name, group.name)}</p>
        <p className="text-small text-text-muted">
          {[group.description, t.count('Members', group.memberCount)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="flex gap-2 max-md:w-full">
        <Button
          variant="primary"
          className="max-md:flex-1"
          disabled={answer.isPending}
          onClick={() => answer.mutate(true)}
        >
          {t('Needs_Accept')}
        </Button>
        <Button className="max-md:flex-1" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
          {t('Needs_Decline')}
        </Button>
      </div>
    </Card>
  );
}

function GroupCard({ group }: { group: Group }) {
  const t = useText();
  const { server, format } = useServer();
  const image = groupImage(server.id, group);
  const mine = isMine(group);
  return (
    <Card className="group relative flex w-full flex-col overflow-hidden transition-colors duration-120 hover:border-border-hover">
      <div className={cn('shrink-0 overflow-hidden', image ? 'h-20' : 'h-1.5', !image && colorOf(group.id))}>
        {image && (
          <img
            src={image}
            alt=""
            loading="lazy"
            className="size-full object-cover motion-safe:transition-transform motion-safe:duration-250 motion-safe:group-hover:scale-103"
          />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h2 className="text-heading font-semibold wrap-anywhere">
          {/* The whole card opens the group. */}
          <AppLink href={groupHref(server.id, group.id)} className="after:absolute after:inset-0">
            {group.name}
          </AppLink>
        </h2>
        {group.description && <p className="line-clamp-2 text-text-muted">{group.description}</p>}
        <Tags tags={group.tags} />
        {group.playing > 0 && (
          <p className="flex items-center gap-2 text-small text-mint">
            <span className="size-2 rounded-full bg-mint-fill" />
            {t.count('Grp_Playing', group.playing)}
          </p>
        )}
        {group.eventTitle && group.eventStart ? (
          <p className="flex items-center gap-2 text-small">
            <Icon name="events" className="size-4 text-text-subtle" />
            <span className="truncate">
              {group.eventTitle}, {format.day(group.eventStart)} {format.time(group.eventStart)}
            </span>
          </p>
        ) : (
          mine && <p className="text-small text-text-subtle">{t('Next_Empty')}</p>
        )}
        <div className="mt-auto flex min-h-11 items-center gap-3 pt-2">
          {group.members.length > 0 ? (
            <Avatars ids={group.members} />
          ) : (
            <span className="text-small text-text-subtle">{t.count('Members', group.memberCount)}</span>
          )}
          <span className="flex-1" />
          {group.asking > 0 ? (
            <Badge tone="warn">{t.count('Grp_Asking', group.asking)}</Badge>
          ) : group.relation === 'organizer' ? (
            <Badge>{t('Ev_YouOrganize')}</Badge>
          ) : (
            !mine && <JoinButton group={group} className="relative" />
          )}
        </div>
      </div>
    </Card>
  );
}

/** Built-in tags are kept in English and shown in the reader's language. */
export const tagName = (t: ReturnType<typeof useText>, tag: string) =>
  ['games', 'series', 'films', 'anime'].includes(tag) ? t(`Tag_${tag}` as TextKey) : tag;

export function Tags({ tags, children }: { tags: string[]; children?: ReactNode }) {
  const t = useText();
  if (tags.length === 0 && !children) return null;
  return (
    <p className="flex flex-wrap gap-1.5">
      {children}
      {tags.map((tag) => (
        <Badge key={tag}>{tagName(t, tag)}</Badge>
      ))}
    </p>
  );
}

/** Asking to get into a group and taking that back; each undoes the other. */
export function JoinButton({
  group,
  primary,
  className,
}: {
  group: Pick<Group, 'id' | 'relation' | 'open'>;
  primary?: boolean;
  className?: string;
}) {
  const t = useText();
  const { server } = useServer();
  const options = { path: { guildId: server.id, groupId: group.id }, throwOnError: true } as const;
  const asked = group.relation === 'requested';
  const change = useGroupChange<boolean>({
    send: (ask) => (ask ? askToJoinGroup(options) : takeBackGroupRequest(options)),
    done: (ask) => t(ask ? 'Grp_DoneAsked' : 'Grp_DoneTakenBack'),
    undo: (ask) => () => (ask ? takeBackGroupRequest(options) : askToJoinGroup(options)),
  });
  if (!asked && !group.open) return <Badge>{t('Grp_ByInvitation')}</Badge>;
  return (
    <Button
      variant={primary && !asked ? 'primary' : 'secondary'}
      className={className}
      disabled={change.isPending}
      onClick={() => change.mutate(!asked)}
    >
      {t(asked ? 'Grp_TakeBackRequest' : 'Grp_AskToJoin')}
    </Button>
  );
}

function NewGroup({ open, close }: { open: boolean; close: () => void }) {
  const t = useText();
  const navigate = useNavigate();
  const { server } = useServer();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [game, setGame] = useState('');
  const [canAsk, setCanAsk] = useState(false);
  const create = useGroupChange({
    send: async () => {
      const result = await createGroup({
        path: { guildId: server.id },
        body: {
          name: name.trim(),
          description: description.trim() || null,
          game: gameEntry(game).name || null,
          steam: gameEntry(game).steam,
          open: canAsk,
        },
        throwOnError: true,
      });
      if (result.data.groupId)
        await navigate({
          to: '/servers/$serverId/groups/$groupId/{-$tab}',
          params: { serverId: server.id, groupId: result.data.groupId, tab: 'members' },
        });
      return result;
    },
    done: 'Grp_DoneCreated',
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Action_NewGroup')}
      footer={
        <Button
          type="submit"
          form="new-group"
          variant="primary"
          className="w-full"
          disabled={!name.trim() || create.isPending}
        >
          {t('Grp_Create')}
        </Button>
      }
    >
      <form
        id="new-group"
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <Field label={t('Grp_Name')} hint={t('Grp_NameHint')}>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            required
            placeholder={t('Grp_NameExample')}
            className={inputClass}
          />
        </Field>
        <Field label={t('Grp_About')}>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={200}
            rows={2}
            placeholder={t('New_Optional')}
            className={cn(inputClass, 'py-2')}
          />
        </Field>
        <Field label={t('Grp_FirstGame')}>
          <input
            value={game}
            onChange={(event) => setGame(event.target.value)}
            maxLength={200}
            placeholder={t('Start_GameExample')}
            className={inputClass}
          />
        </Field>
        <Toggle label={t('Grp_CanAsk')} hint={t('Grp_CanAskNew')} checked={canAsk} onChange={setCanAsk} />
      </form>
    </Sheet>
  );
}
