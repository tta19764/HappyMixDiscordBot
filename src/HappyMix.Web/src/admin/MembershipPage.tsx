import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import {
  decideNewcomer,
  type GuestInvite,
  inviteGuests,
  type MembershipBoard,
  type NewcomerDecision,
  type NewcomerOutcome,
  setRegular,
  type TemporaryState,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, type Tone } from '@/components/ui';
import { Block, Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note, PageHead, Tabs } from './parts';

/** Who joined and waits for a decision, the regulars, the other members and temporary guests. */
export function MembershipPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const { queries } = useServer();
  return (
    <>
      <PageHead title={t('Newcomers_Title')} lead={t('Mbr_Lead')} />
      <Loaded query={useQuery(queries.membership)}>{(board) => <Board board={board} tab={tab} />}</Loaded>
    </>
  );
}

function Board({ board, tab }: { board: MembershipBoard; tab: string | undefined }) {
  const t = useText();
  const known = ['regulars', 'members', 'guests'].includes(tab ?? '') ? tab : undefined;
  return (
    <>
      <Tabs
        label={t('Newcomers_Title')}
        page="membership"
        open={known}
        items={[
          { label: t('Mbr_Queue'), count: board.queue.length },
          { key: 'regulars', label: t('Mbr_Regulars'), count: board.regulars.length },
          { key: 'members', label: t('Mbr_Members'), count: board.members.length },
          { key: 'guests', label: t('Mbr_Guests'), count: board.temporary.filter((item) => !item.goneAt).length },
        ]}
      />
      <div key={known ?? 'queue'} className="page-in space-y-4">
        {known === 'regulars' ? (
          <Regulars board={board} />
        ) : known === 'members' ? (
          <Members ids={board.members} />
        ) : known === 'guests' ? (
          <Guests board={board} />
        ) : (
          <Queue board={board} />
        )}
      </div>
    </>
  );
}

const outcomes: Record<NewcomerOutcome, TextKey> = {
  kept: 'Mbr_Kept',
  removed: 'Mbr_WasRemoved',
  waitingForVoice: 'Mbr_WillRemove',
  failed: 'Mbr_CantRemove',
  stale: 'Mbr_Stale',
};

function useDecision() {
  const t = useText();
  const { server } = useServer();
  return useChange<{ id: string; name: string; decision: NewcomerDecision }>({
    send: async ({ id, name, decision }) => {
      const { data } = await decideNewcomer({
        path: { guildId: server.id, memberId: id },
        body: { decision },
        throwOnError: true,
      });
      const good = data.outcome !== 'failed' && data.outcome !== 'stale';
      (good ? toast.success : toast.error)(t(outcomes[data.outcome], name));
    },
    refresh: [['membership'], ['navigation'], ['people'], ['settings', 'members']],
  });
}

const Lead = ({ children }: { children: ReactNode }) => <p className="max-w-prose text-text-muted">{children}</p>;

function Who({
  id,
  name,
  url,
  hint,
  children,
}: {
  id: string;
  name: string;
  url: string | null;
  hint?: string;
  children?: ReactNode;
}) {
  const { server } = useServer();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <Avatar id={id} name={name} url={url} />
      <span className="min-w-0 flex-1 basis-40">
        <AppLink
          href={`/app/servers/${server.id}/settings/members/${id}`}
          className="block truncate font-medium hover:underline"
        >
          {name}
        </AppLink>
        {hint && <span className="block text-small text-text-subtle">{hint}</span>}
      </span>
      {children}
    </li>
  );
}

function Queue({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { format } = useServer();
  const decide = useDecision();
  const [asking, setAsking] = useState<MembershipBoard['queue'][number]>();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Lead>{t('Mbr_QueueHint')}</Lead>
      {!board.queueOn && <Note tone="warn">{t('Mbr_QueueOff')}</Note>}
      {!board.canKick && <Note tone="warn">{t('Mbr_NoKick')}</Note>}
      {board.queue.length === 0 ? (
        <Empty title={t('Mbr_QueueEmpty')} body={t('Mbr_QueueEmptyBody')} />
      ) : (
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {board.queue.map((item) => (
              <Who
                key={item.userId}
                id={item.userId}
                name={item.name}
                url={item.avatarUrl}
                hint={t('Mbr_JoinedAt', format.ago(item.joinedAt))}
              >
                {item.inVoice && <Badge tone="good">{t('Mbr_InVoice')}</Badge>}
                {item.wasTemporary && <Badge tone="warn">{t('Mbr_WasTemporary')}</Badge>}
                <span className="flex gap-2 max-sm:w-full">
                  <Button
                    variant="primary"
                    className="max-sm:flex-1"
                    busy={decide.isPending}
                    onClick={() => decide.mutate({ id: item.userId, name: item.name, decision: 'regular' })}
                  >
                    <Icon name="check" />
                    {t('Mbr_Keep')}
                    <span className="sr-only"> · {item.name}</span>
                  </Button>
                  <Button
                    className="max-sm:flex-1"
                    busy={decide.isPending}
                    onClick={() => {
                      setAsking(item);
                      setOpen(true);
                    }}
                  >
                    {t('Mbr_MakeTemporary')}
                    <span className="sr-only"> · {item.name}</span>
                  </Button>
                </span>
              </Who>
            ))}
          </ul>
        </Card>
      )}
      <Confirm
        open={open}
        close={() => setOpen(false)}
        title={t('Mbr_TemporaryAsk', asking?.name ?? '')}
        action={t('Mbr_MakeTemporary')}
        onConfirm={() => {
          setOpen(false);
          if (asking) decide.mutate({ id: asking.userId, name: asking.name, decision: 'temporary' });
        }}
      >
        <p>{t(asking?.inVoice ? 'Mbr_TemporaryVoiceBody' : 'Mbr_TemporaryBody')}</p>
      </Confirm>
    </>
  );
}

function useRegular() {
  const t = useText();
  const { server, person } = useServer();
  const send = ({ id, on }: { id: string; on: boolean }) =>
    setRegular({ path: { guildId: server.id, memberId: id }, body: { regular: on }, throwOnError: true });
  return useChange<{ id: string; on: boolean }>({
    send,
    done: ({ id, on }) => t(on ? 'Mbr_Made' : 'Mbr_Unmade', person(id).name),
    undo:
      ({ id, on }) =>
      () =>
        send({ id, on: !on }),
    refresh: [['membership'], ['people'], ['settings', 'members']],
  });
}

function Regulars({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { server, person, format } = useServer();
  const change = useRegular();
  return (
    <>
      <Lead>{t('Mbr_RegularsHint')}</Lead>
      <AppLink
        href={`/app/servers/${server.id}/settings`}
        className="inline-block text-small text-text-muted underline underline-offset-3 hover:text-text"
      >
        {t('Mbr_RegularsSettings')}
      </AppLink>
      {board.regulars.length === 0 ? (
        <Empty title={t('Mbr_NoRegulars')} body={t('Mbr_NoRegularsBody')} />
      ) : (
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {board.regulars
              .toSorted((one, other) => person(one.userId).name.localeCompare(person(other.userId).name))
              .map((mark) => (
                <Who
                  key={mark.userId}
                  id={mark.userId}
                  name={person(mark.userId).name}
                  url={person(mark.userId).avatarUrl}
                  hint={t('Mbr_MarkedBy', person(mark.markedBy).name, format.date(mark.markedAt))}
                >
                  <Button onClick={() => change.mutate({ id: mark.userId, on: false })}>
                    {t('Mbr_Unmark')}
                    <span className="sr-only"> · {person(mark.userId).name}</span>
                  </Button>
                </Who>
              ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Members({ ids }: { ids: string[] }) {
  const t = useText();
  const { person } = useServer();
  const change = useRegular();
  const [search, setSearch] = useState('');
  const found = ids
    .map((id) => person(id))
    .filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((one, other) => one.name.localeCompare(other.name));
  return (
    <>
      <Lead>{t('Mbr_MembersHint')}</Lead>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        aria-label={t('Mem_Search')}
        placeholder={t('Mem_Search')}
        className={inputClass}
      />
      {found.length === 0 ? (
        <Empty title={t('Mem_None')} />
      ) : (
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {found.map(({ id, name, avatarUrl }) => (
              <Who key={id} id={id} name={name} url={avatarUrl}>
                <Button onClick={() => change.mutate({ id, on: true })}>
                  {t('Mbr_Mark')}
                  <span className="sr-only"> · {name}</span>
                </Button>
              </Who>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

const states: Record<TemporaryState, [TextKey, Tone]> = {
  guest: ['Mbr_StateGuest', 'info'],
  leaving: ['Mbr_StateLeaving', 'warn'],
  failed: ['Mbr_StateFailed', 'live'],
  removed: ['Mbr_StateRemoved', 'plain'],
  left: ['Mbr_StateLeft', 'plain'],
};

function Guests({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { format } = useServer();
  const decide = useDecision();
  const [asking, setAsking] = useState<MembershipBoard['temporary'][number]>();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Lead>{t('Mbr_GuestsHint')}</Lead>
      <Invites board={board} />
      {board.temporary.length === 0 ? (
        <Empty title={t('Mbr_NoGuests')} />
      ) : (
        <Card className="px-4">
          <ul className="divide-y divide-border">
            {board.temporary.map((item) => (
              <Who
                key={item.userId}
                id={item.userId}
                name={item.name}
                url={item.avatarUrl}
                hint={[
                  item.decidedAt && t('Mbr_DecidedAt', format.moment(item.decidedAt)),
                  item.goneAt && t('Mbr_GoneAt', format.moment(item.goneAt)),
                  item.error,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                <Badge tone={states[item.state][1]}>{t(states[item.state][0])}</Badge>
                {!item.goneAt && (
                  <span className="flex gap-2 max-sm:w-full">
                    <Button
                      className="max-sm:flex-1"
                      busy={decide.isPending}
                      onClick={() => decide.mutate({ id: item.userId, name: item.name, decision: 'regular' })}
                    >
                      {t('Mbr_Keep')}
                      <span className="sr-only"> · {item.name}</span>
                    </Button>
                    <Button
                      className="max-sm:flex-1"
                      busy={decide.isPending}
                      disabled={!board.canKick}
                      onClick={() => {
                        setAsking(item);
                        setOpen(true);
                      }}
                    >
                      {t('Mbr_RemoveNow')}
                      <span className="sr-only"> · {item.name}</span>
                    </Button>
                  </span>
                )}
              </Who>
            ))}
          </ul>
        </Card>
      )}
      <Confirm
        open={open}
        close={() => setOpen(false)}
        title={t('Mbr_RemoveAsk', asking?.name ?? '')}
        action={t('Mbr_RemoveNow')}
        onConfirm={() => {
          setOpen(false);
          if (asking) decide.mutate({ id: asking.userId, name: asking.name, decision: 'remove' });
        }}
      >
        <p>{t('Mbr_RemoveBody')}</p>
      </Confirm>
    </>
  );
}

function Invites({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { server, format } = useServer();
  const [channelId, setChannel] = useState(board.channels[0]?.id ?? '');
  const [uses, setUses] = useState(1);
  const [hours, setHours] = useState(24);
  const copy = (invite: GuestInvite) =>
    navigator.clipboard.writeText(invite.url).then(
      () => void toast.success(t('Mbr_LinkCopied')),
      () => void toast.error(t('Mbr_LinkNotCopied')),
    );
  const make = useChange({
    send: () => inviteGuests({ path: { guildId: server.id }, body: { channelId, uses, hours }, throwOnError: true }),
    done: 'Mbr_LinkMade',
    refresh: [['membership']],
  });
  const problem = !board.canInvite ? 'Mbr_NeedsManage' : board.channels.length === 0 ? 'Mbr_NeedsCreate' : undefined;
  return (
    <Block title={t('Mbr_InviteTitle')}>
      <p className="-mt-2 mb-3 max-w-prose text-small text-text-subtle">{t('Mbr_InviteHint')}</p>
      {problem ? (
        <Note tone="warn">{t(problem)}</Note>
      ) : (
        <form
          className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            make.mutate();
          }}
        >
          <Field label={t('Mbr_InviteChannel')}>
            <select value={channelId} onChange={(event) => setChannel(event.target.value)} className={inputClass}>
              {board.channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.voice ? t('Mbr_VoiceChannel', channel.name) : `#${channel.name}`}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Mbr_InviteUses')}>
            <select value={uses} onChange={(event) => setUses(Number(event.target.value))} className={inputClass}>
              {[1, 5, 10, 0].map((value) => (
                <option key={value} value={value}>
                  {value || t('Mbr_NoLimit')}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Mbr_InviteHours')}>
            <select value={hours} onChange={(event) => setHours(Number(event.target.value))} className={inputClass}>
              {[1, 24, 168].map((value) => (
                <option key={value} value={value}>
                  {format.amount(value * 60)}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" variant="primary" busy={make.isPending} className="min-h-10">
            {t('Mbr_InviteMake')}
          </Button>
        </form>
      )}
      {board.invites.length > 0 && (
        <ul className={cn('mt-4 divide-y divide-border border-t border-border')}>
          {board.invites.map((invite) => (
            <li key={invite.url} className="flex flex-wrap items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">{invite.url}</span>
                <span className="block text-small text-text-subtle">
                  {[
                    invite.maxUses > 0 ? t('Mbr_UsedOf', invite.uses, invite.maxUses) : t('Mbr_Used', invite.uses),
                    invite.expiresAt && t('Mbr_Until', format.moment(invite.expiresAt)),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Button onClick={() => void copy(invite)}>
                <Icon name="copy" />
                {t('Mbr_CopyLink')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}
