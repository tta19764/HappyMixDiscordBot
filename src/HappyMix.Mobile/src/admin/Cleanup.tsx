import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { type CleanupResult, deleteIdleChannels, type IdleList, removeIdleMembers } from '@/api/generated';
import { useChange } from '../changes';
import { Choice } from '../pickers';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { Badge, Button, Confirm, Loaded, Picture, Section, Segments, Txt } from '../ui';
import { idleChoices, Place } from './Activity';
import { amount } from './amount';
import { Note } from './parts';

type Days = (typeof idleChoices)[number];

/** Members and channels nobody heard from, to choose and remove. */
export function Cleanup({
  query,
  days,
  onDays,
}: {
  query: UseQueryResult<IdleList>;
  days: Days;
  onDays: (days: Days) => void;
}) {
  const t = useText();
  const { server, person, format } = useServer();
  const path = { guildId: server.id };
  const seen = (at: string | null, since: string | null, word: TextKey) =>
    [at ? t('Act_Seen', format.ago(at)) : t('Act_NeverSeen'), since && t(word, format.date(since))]
      .filter(Boolean)
      .join(' · ');
  return (
    <>
      <Txt bold>{t('Act_IdleFor')}</Txt>
      <Segments
        value={days}
        onChange={onDays}
        options={idleChoices.map((value) => ({ value, label: amount(t, format, Number(value) * 1440) }))}
      />
      <Loaded query={query}>
        {(idle) => (
          <>
            {idle.tooShort && <Note tone="warn">{t('Act_TooShort', amount(t, format, Number(days) * 1440))}</Note>}
            <Picker
              key={`members-${days}`}
              title={t('Act_IdleMembers')}
              lead={t('Act_IdleMembersHint')}
              items={idle.members.map((member) => ({
                id: member.userId,
                name: person(member.userId).name,
                hint: seen(member.lastSeen, member.joinedAt, 'Act_JoinedAt'),
                picture: (
                  <Picture
                    id={member.userId}
                    name={person(member.userId).name}
                    url={person(member.userId).avatarUrl}
                    size={36}
                  />
                ),
              }))}
              action={(count) => t.count('Act_RemoveMembers', count)}
              warning={t('Act_RemoveMembersBody')}
              done="Act_MembersRemoved"
              send={async (ids) =>
                (await removeIdleMembers({ path, body: { ids, idleDays: Number(days) }, throwOnError: true })).data
              }
            />
            <Picker
              key={`channels-${days}`}
              title={t('Act_IdleChannels')}
              lead={t('Act_IdleChannelsHint')}
              items={idle.channels.map((channel) => ({
                id: channel.id,
                name: channel.name,
                hint: [channel.category, seen(channel.lastSeen, channel.createdAt, 'Act_CreatedAt')]
                  .filter(Boolean)
                  .join(' · '),
                picture: <Place kind={channel.kind} />,
              }))}
              action={(count) => t.count('Act_DeleteChannels', count)}
              warning={t('Act_DeleteChannelsBody')}
              done="Act_ChannelsDeleted"
              send={async (ids) =>
                (await deleteIdleChannels({ path, body: { ids, idleDays: Number(days) }, throwOnError: true })).data
              }
            />
          </>
        )}
      </Loaded>
    </>
  );
}

const most = 100;
const pageSize = 30;

function Picker({
  title,
  lead,
  items,
  action,
  warning,
  done,
  send,
}: {
  title: string;
  lead: string;
  items: { id: string; name: string; hint: string; picture: ReactNode }[];
  action: (count: number) => string;
  warning: string;
  done: TextKey;
  send: (ids: string[]) => Promise<CleanupResult>;
}) {
  const t = useText();
  const [chosen, setChosen] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<CleanupResult>();
  const [shown, setShown] = useState(pageSize);
  // Someone may have come back since they were chosen.
  const ids = chosen.filter((id) => items.some((item) => item.id === id));
  const clean = useChange<string[]>({
    send: async (input) => setResult(await send(input)),
    after: () => setChosen([]),
    parts: [['activity'], ['people'], ['membership']],
  });
  const all = items.slice(0, most).map((item) => item.id);
  return (
    <Section title={title} aside={<Badge>{String(items.length)}</Badge>}>
      <Txt size="small" tone="subtle">
        {lead}
      </Txt>
      {result && (
        <Note tone="good">
          {`${t.count(done, result.removed)} ${result.skipped > 0 ? t('Act_Skipped', result.skipped) : ''}`.trim()}
        </Note>
      )}
      {items.length === 0 ? (
        <Txt tone="muted">{t('Act_NobodyIdle')}</Txt>
      ) : (
        <>
          <Choice
            label={items.length > most ? t('Act_ChooseFirst', most) : t('Act_ChooseAll')}
            selected={ids.length === all.length}
            onPress={() => setChosen(ids.length === all.length ? [] : all)}
          />
          {items.slice(0, shown).map((item) => {
            const on = ids.includes(item.id);
            return (
              <Choice
                key={item.id}
                label={item.name}
                hint={item.hint}
                before={item.picture}
                selected={on}
                disabled={!on && ids.length >= most}
                onPress={() => setChosen(on ? ids.filter((id) => id !== item.id) : [...ids, item.id])}
              />
            );
          })}
          {items.length > shown && <Button onPress={() => setShown(shown + pageSize)}>{t('Act_More')}</Button>}
          <Button kind="danger" busy={clean.isPending} disabled={ids.length === 0} onPress={() => setAsking(true)}>
            {ids.length === 0 ? t('Act_NoneChosen') : action(ids.length)}
          </Button>
        </>
      )}
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={`${action(ids.length)}?`}
        body={`${warning}\n\n${items
          .filter((item) => ids.includes(item.id))
          .map((item) => `• ${item.name}`)
          .join('\n')}`}
        action={action(ids.length)}
        onConfirm={() => {
          setAsking(false);
          clean.mutate(ids);
        }}
      />
    </Section>
  );
}
