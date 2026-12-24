import { setStringAsync } from 'expo-clipboard';
import { type Href, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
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
import { useChange } from '../changes';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { Badge, Button, Confirm, Empty, Input, Picture, Rows, Section, type Tone, Txt, useToast } from '../ui';
import { amount } from './amount';
import { Note } from './parts';

const outcomes: Record<NewcomerOutcome, TextKey> = {
  kept: 'Mbr_Kept',
  removed: 'Mbr_WasRemoved',
  waitingForVoice: 'Mbr_WillRemove',
  failed: 'Mbr_CantRemove',
  stale: 'Mbr_Stale',
};

function useDecision() {
  const t = useText();
  const toast = useToast();
  const { server } = useServer();
  return useChange<{ id: string; name: string; decision: NewcomerDecision }>({
    send: async ({ id, name, decision }) => {
      const { data } = await decideNewcomer({
        path: { guildId: server.id, memberId: id },
        body: { decision },
        throwOnError: true,
      });
      toast({
        text: t(outcomes[data.outcome], name),
        bad: data.outcome === 'failed' || data.outcome === 'stale',
      });
    },
    parts: [['membership'], ['navigation'], ['people'], ['settings', 'members']],
  });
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
    parts: [['membership'], ['people'], ['settings', 'members']],
  });
}

/** Someone, whose record opens when pressed. They may have left already, so the name comes along. */
function Who({
  id,
  name,
  url,
  hint,
  badges,
  children,
}: {
  id: string;
  name: string;
  url: string | null;
  hint?: string;
  badges?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={{ padding: 14, gap: 10 }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/member-record', params: { id } })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
      >
        <Picture id={id} name={name} url={url} size={36} />
        <View style={{ flex: 1 }}>
          <Txt bold lines={1}>
            {name}
          </Txt>
          {hint ? (
            <Txt size="small" tone="subtle">
              {hint}
            </Txt>
          ) : null}
        </View>
      </Pressable>
      {badges && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{badges}</View>}
      {children}
    </View>
  );
}

const two = { flexDirection: 'row', gap: 8 } as const;

export function Queue({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { format } = useServer();
  const decide = useDecision();
  const [asking, setAsking] = useState<MembershipBoard['queue'][number]>();
  return (
    <>
      <Txt tone="muted">{t('Mbr_QueueHint')}</Txt>
      {!board.queueOn && <Note tone="warn">{t('Mbr_QueueOff')}</Note>}
      {!board.canKick && <Note tone="warn">{t('Mbr_NoKick')}</Note>}
      {board.queue.length === 0 ? (
        <Empty title={t('Mbr_QueueEmpty')} body={t('Mbr_QueueEmptyBody')} />
      ) : (
        <Rows>
          {board.queue.map((item) => (
            <Who
              key={item.userId}
              id={item.userId}
              name={item.name}
              url={item.avatarUrl}
              hint={t('Mbr_JoinedAt', format.ago(item.joinedAt))}
              badges={
                (item.inVoice || item.wasTemporary) && (
                  <>
                    {item.inVoice && <Badge tone="good">{t('Mbr_InVoice')}</Badge>}
                    {item.wasTemporary && <Badge tone="warn">{t('Mbr_WasTemporary')}</Badge>}
                  </>
                )
              }
            >
              <View style={two}>
                <Button
                  kind="primary"
                  icon="check"
                  style={{ flex: 1 }}
                  busy={decide.isPending}
                  onPress={() => decide.mutate({ id: item.userId, name: item.name, decision: 'regular' })}
                >
                  {t('Mbr_Keep')}
                </Button>
                <Button style={{ flex: 1 }} busy={decide.isPending} onPress={() => setAsking(item)}>
                  {t('Mbr_MakeTemporary')}
                </Button>
              </View>
            </Who>
          ))}
        </Rows>
      )}
      <Confirm
        open={asking !== undefined}
        close={() => setAsking(undefined)}
        title={t('Mbr_TemporaryAsk', asking?.name ?? '')}
        body={t(asking?.inVoice ? 'Mbr_TemporaryVoiceBody' : 'Mbr_TemporaryBody')}
        action={t('Mbr_MakeTemporary')}
        onConfirm={() => {
          if (asking) decide.mutate({ id: asking.userId, name: asking.name, decision: 'temporary' });
          setAsking(undefined);
        }}
      />
    </>
  );
}

export function Regulars({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { person, format } = useServer();
  const change = useRegular();
  return (
    <>
      <Txt tone="muted">{t('Mbr_RegularsHint')}</Txt>
      <Button icon="settings" onPress={() => router.push('/settings' as Href)}>
        {t('Mbr_RegularsSettings')}
      </Button>
      {board.regulars.length === 0 ? (
        <Empty title={t('Mbr_NoRegulars')} body={t('Mbr_NoRegularsBody')} />
      ) : (
        <Rows>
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
                <Button onPress={() => change.mutate({ id: mark.userId, on: false })}>{t('Mbr_Unmark')}</Button>
              </Who>
            ))}
        </Rows>
      )}
    </>
  );
}

const pageSize = 50;

export function Members({ ids }: { ids: string[] }) {
  const t = useText();
  const { person } = useServer();
  const change = useRegular();
  const [search, setSearch] = useState('');
  const [count, setCount] = useState(pageSize);
  const found = ids
    .map((id) => person(id))
    .filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((one, other) => one.name.localeCompare(other.name));
  return (
    <>
      <Txt tone="muted">{t('Mbr_MembersHint')}</Txt>
      <Input label={t('Mem_Search')} value={search} onChangeText={setSearch} />
      {found.length === 0 ? (
        <Empty title={t('Mem_None')} />
      ) : (
        <Rows>
          {found.slice(0, count).map(({ id, name, avatarUrl }) => (
            <Who key={id} id={id} name={name} url={avatarUrl}>
              <Button onPress={() => change.mutate({ id, on: true })}>{t('Mbr_Mark')}</Button>
            </Who>
          ))}
        </Rows>
      )}
      {found.length > count && <Button onPress={() => setCount(count + pageSize)}>{t('Act_More')}</Button>}
    </>
  );
}

const states: Record<TemporaryState, [TextKey, Tone]> = {
  guest: ['Mbr_StateGuest', 'info'],
  leaving: ['Mbr_StateLeaving', 'warn'],
  failed: ['Mbr_StateFailed', 'bad'],
  removed: ['Mbr_StateRemoved', 'plain'],
  left: ['Mbr_StateLeft', 'plain'],
};

export function Guests({ board }: { board: MembershipBoard }) {
  const t = useText();
  const { format } = useServer();
  const decide = useDecision();
  const [asking, setAsking] = useState<MembershipBoard['temporary'][number]>();
  return (
    <>
      <Txt tone="muted">{t('Mbr_GuestsHint')}</Txt>
      <Invites board={board} />
      {board.temporary.length === 0 ? (
        <Empty title={t('Mbr_NoGuests')} />
      ) : (
        <Rows>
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
              badges={<Badge tone={states[item.state][1]}>{t(states[item.state][0])}</Badge>}
            >
              {!item.goneAt && (
                <View style={two}>
                  <Button
                    style={{ flex: 1 }}
                    busy={decide.isPending}
                    onPress={() => decide.mutate({ id: item.userId, name: item.name, decision: 'regular' })}
                  >
                    {t('Mbr_Keep')}
                  </Button>
                  <Button
                    style={{ flex: 1 }}
                    busy={decide.isPending}
                    disabled={!board.canKick}
                    onPress={() => setAsking(item)}
                  >
                    {t('Mbr_RemoveNow')}
                  </Button>
                </View>
              )}
            </Who>
          ))}
        </Rows>
      )}
      <Confirm
        open={asking !== undefined}
        close={() => setAsking(undefined)}
        title={t('Mbr_RemoveAsk', asking?.name ?? '')}
        body={t('Mbr_RemoveBody')}
        action={t('Mbr_RemoveNow')}
        onConfirm={() => {
          if (asking) decide.mutate({ id: asking.userId, name: asking.name, decision: 'remove' });
          setAsking(undefined);
        }}
      />
    </>
  );
}

function Invites({ board }: { board: MembershipBoard }) {
  const t = useText();
  const toast = useToast();
  const { server, format } = useServer();
  const [channelId, setChannel] = useState(board.channels[0]?.id ?? '');
  const [uses, setUses] = useState('1');
  const [hours, setHours] = useState('24');
  const copy = async (invite: GuestInvite) => {
    const copied = await setStringAsync(invite.url).catch(() => false);
    toast({ text: t(copied ? 'Mbr_LinkCopied' : 'Mbr_LinkNotCopied'), bad: !copied });
  };
  const make = useChange({
    send: () =>
      inviteGuests({
        path: { guildId: server.id },
        body: { channelId, uses: Number(uses), hours: Number(hours) },
        throwOnError: true,
      }),
    done: () => t('Mbr_LinkMade'),
    parts: [['membership']],
  });
  const problem = !board.canInvite ? 'Mbr_NeedsManage' : board.channels.length === 0 ? 'Mbr_NeedsCreate' : undefined;
  return (
    <Section title={t('Mbr_InviteTitle')}>
      <Txt size="small" tone="subtle">
        {t('Mbr_InviteHint')}
      </Txt>
      {problem ? (
        <Note tone="warn">{t(problem)}</Note>
      ) : (
        <>
          <Field label={t('Mbr_InviteChannel')}>
            <Select
              label={t('Mbr_InviteChannel')}
              value={channelId}
              onChange={setChannel}
              options={board.channels.map((channel) => ({
                value: channel.id,
                label: channel.voice ? t('Mbr_VoiceChannel', channel.name) : `#${channel.name}`,
              }))}
            />
          </Field>
          <Field label={t('Mbr_InviteUses')}>
            <Select
              label={t('Mbr_InviteUses')}
              value={uses}
              onChange={setUses}
              options={['1', '5', '10', '0'].map((value) => ({
                value,
                label: value === '0' ? t('Mbr_NoLimit') : value,
              }))}
            />
          </Field>
          <Field label={t('Mbr_InviteHours')}>
            <Select
              label={t('Mbr_InviteHours')}
              value={hours}
              onChange={setHours}
              options={['1', '24', '168'].map((value) => ({ value, label: amount(t, format, Number(value) * 60) }))}
            />
          </Field>
          <Button kind="primary" busy={make.isPending} onPress={() => make.mutate()}>
            {t('Mbr_InviteMake')}
          </Button>
        </>
      )}
      {board.invites.map((invite) => (
        <View key={invite.url} style={{ gap: 8 }}>
          <View>
            <Txt bold selectable>
              {invite.url}
            </Txt>
            <Txt size="small" tone="subtle">
              {[
                invite.maxUses > 0 ? t('Mbr_UsedOf', invite.uses, invite.maxUses) : t('Mbr_Used', invite.uses),
                invite.expiresAt && t('Mbr_Until', format.moment(invite.expiresAt)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
          </View>
          <Button icon="copy" onPress={() => void copy(invite)}>
            {t('Mbr_CopyLink')}
          </Button>
        </View>
      ))}
    </Section>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <View style={{ gap: 6 }}>
    <Txt size="small" bold>
      {label}
    </Txt>
    <View style={{ flexDirection: 'row' }}>{children}</View>
  </View>
);
