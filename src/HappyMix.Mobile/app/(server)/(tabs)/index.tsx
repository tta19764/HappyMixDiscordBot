import { type UseQueryResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Children, type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  answerJoinRequest,
  type HomeEvent,
  type HomeFree,
  type HomeGroupCard,
  type HomeMatch,
  type HomeNeeds,
  type HomeNext,
  type HomeVoiceRoom,
  type HomeVote,
} from '@/api/generated';
import { listNeeds, type Need } from '@/home/listNeeds';
import { optionLabel, useChange, useEventAnswer, useVote } from '../../../src/changes';
import { GoingButtons } from '../../../src/GoingButtons';
import { useServer, useText } from '../../../src/server';
import type { TextKey } from '../../../src/text';
import { useColors } from '../../../src/theme';
import { Avatars, Badge, Button, Card, Loaded, Picture, Screen, type Tone, Txt } from '../../../src/ui';

/** The blocks the app has, in the order the member chose on the site. */
const known = ['needs', 'next', 'groups', 'voice', 'free'] as const;
type Block = (typeof known)[number];

export default function Home() {
  const t = useText();
  const cache = useQueryClient();
  const { queries, session, person, format } = useServer();
  const layout = useQuery(queries.layout);
  const { data: needs } = useQuery(queries.needs);
  const hour = format.hourNow();
  const greeting =
    hour >= 5 && hour < 12 ? 'Greeting_Morning' : hour >= 12 && hour < 18 ? 'Greeting_Day' : 'Greeting_Evening';
  const waiting = needs && listNeeds(needs).length;
  return (
    <Screen onRefresh={() => cache.invalidateQueries({ queryKey: [...queries.key, 'home'] })}>
      <View>
        <Txt size="title">{t(greeting, person(session.userId).name)}</Txt>
        {waiting !== undefined && (
          <Txt size="small" tone="muted">
            {waiting === 0 ? t('Waiting_zero') : t.count('Waiting', waiting)}
          </Txt>
        )}
      </View>
      <Loaded query={layout}>
        {({ order, hidden }) =>
          order
            .filter((key): key is Block => known.includes(key as Block) && !hidden.includes(key))
            .map((key) => <HomeBlock key={key} block={key} />)
        }
      </Loaded>
    </Screen>
  );
}

function HomeBlock({ block }: { block: Block }) {
  if (block === 'needs') return <NeedsBlock />;
  if (block === 'next') return <NextBlock />;
  if (block === 'groups') return <GroupsBlock />;
  return block === 'voice' ? <VoiceBlock /> : <FreeBlock />;
}

/** A block with nothing to show takes no place. */
function Section<D>({
  title,
  query,
  isEmpty,
  children,
}: {
  title: TextKey;
  query: UseQueryResult<D>;
  isEmpty: (data: D) => boolean;
  children: (data: D) => ReactNode;
}) {
  const t = useText();
  if (query.data !== undefined && isEmpty(query.data)) return null;
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <Txt size="heading">{t(title)}</Txt>
      <Loaded query={query}>{children}</Loaded>
    </View>
  );
}

function NeedsBlock() {
  const { queries } = useServer();
  return (
    <Section<HomeNeeds>
      title="Block_needs"
      query={useQuery(queries.needs)}
      isEmpty={(data) => listNeeds(data).length === 0}
    >
      {(data) => listNeeds(data).map((need) => <NeedCard key={need.key} need={need} />)}
    </Section>
  );
}

function NeedCard({ need }: { need: Need }) {
  const t = useText();
  const { server, person, format } = useServer();
  const answer = useEventAnswer();
  const join = useChange<boolean>({
    send: (approve) =>
      need.kind === 'join'
        ? answerJoinRequest({
            path: { guildId: server.id, groupId: need.item.groupId, memberId: need.item.userId },
            body: { approve },
            throwOnError: true,
          })
        : Promise.resolve(),
    done: (approve) =>
      need.kind === 'join' && approve ? t('Needs_DoneAccept', person(need.item.userId).name) : t('Needs_DoneDecline'),
    parts: [['home'], ['groups']],
  });
  if (need.kind === 'vote') return <VoteNeed vote={need.item} />;
  if (need.kind === 'join')
    return (
      <Card style={{ gap: 12 }}>
        <Badge>{t('Needs_Join')}</Badge>
        <Txt bold>{t('Needs_WantsToJoin', person(need.item.userId).name, need.item.groupName)}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button style={{ flex: 1 }} disabled={join.isPending} onPress={() => join.mutate(true)}>
            {t('Needs_Accept')}
          </Button>
          <Button style={{ flex: 1 }} kind="quiet" disabled={join.isPending} onPress={() => join.mutate(false)}>
            {t('Needs_Decline')}
          </Button>
        </View>
      </Card>
    );
  const { item } = need;
  return (
    <Card style={{ gap: 12 }}>
      <Badge tone="warn">{t('Needs_Event')}</Badge>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: item.eventId, date: item.date } })}
      >
        <Txt bold>{item.title}</Txt>
        <Txt size="small" tone="muted">
          {`${format.day(item.start)}, ${format.time(item.start)}–${format.time(item.end)}`}
          {item.groupName && `, ${item.groupName}`}
        </Txt>
      </Pressable>
      {item.repeats && (
        <Txt size="caption" tone="subtle">
          {t('Needs_Repeats')}
        </Txt>
      )}
      <GoingButtons
        mine={null}
        onAnswer={(going) => answer({ eventId: item.eventId, date: item.date, title: item.title, going, before: null })}
      />
    </Card>
  );
}

function VoteNeed({ vote }: { vote: HomeVote }) {
  const t = useText();
  const { format } = useServer();
  const send = useVote();
  const [chosen, setChosen] = useState<number[]>(vote.mine);
  const toggle = (position: number) => {
    if (!vote.multiple) return send({ vote, positions: [position] });
    setChosen(chosen.includes(position) ? chosen.filter((item) => item !== position) : [...chosen, position]);
  };
  return (
    <Card style={{ gap: 10 }}>
      <Badge>{`${t('Needs_Vote')}, ${format.left(vote.closesAt)}`}</Badge>
      <Txt bold>{vote.question}</Txt>
      {vote.inDiscord ? (
        <Txt size="small" tone="muted">
          {t('Needs_InDiscord')}
        </Txt>
      ) : (
        <>
          {vote.multiple && (
            <Txt size="small" tone="muted">
              {t('Needs_Several')}
            </Txt>
          )}
          {vote.options.map((option) => (
            <Button
              key={option.position}
              selected={chosen.includes(option.position)}
              onPress={() => toggle(option.position)}
            >
              {optionLabel(t, vote, option)}
            </Button>
          ))}
          {vote.multiple && (
            <Button kind="primary" disabled={chosen.length === 0} onPress={() => send({ vote, positions: chosen })}>
              {t('Needs_Send')}
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function NextBlock() {
  const { queries } = useServer();
  return (
    <Section<HomeNext>
      title="Block_next"
      query={useQuery(queries.next)}
      isEmpty={(data) => data.events.length + data.matches.length === 0}
    >
      {(data) => (
        <Rows>
          {[
            ...data.events.map((event) => ({
              at: event.start,
              row: <EventRow key={event.eventId + event.date} event={event} />,
            })),
            ...data.matches.flatMap((match) =>
              match.start ? [{ at: match.start, row: <MatchRow key={match.id} match={match} /> }] : [],
            ),
          ]
            .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
            .map(({ row }) => row)}
        </Rows>
      )}
    </Section>
  );
}

/** A line between the rows of a card. */
function Rows({ children }: { children: ReactNode[] }) {
  const colors = useColors();
  return (
    <Card style={{ padding: 0 }}>
      {Children.map(children, (row, index) => (
        <View style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.border }}>{row}</View>
      ))}
    </Card>
  );
}

function NextRow({
  at,
  title,
  note,
  badge,
  tone,
}: {
  at: string;
  title: string;
  note: string;
  badge?: string;
  tone?: Tone;
}) {
  const { format } = useServer();
  return (
    <View style={{ flexDirection: 'row', gap: 14, padding: 14, alignItems: 'center' }}>
      <View style={{ width: 84 }}>
        <Txt size="small" bold>
          {format.time(at)}
        </Txt>
        <Txt size="caption" tone="muted">
          {format.day(at)}
        </Txt>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt bold lines={2}>
          {title}
        </Txt>
        <Txt size="small" tone="muted" lines={1}>
          {note}
        </Txt>
        {badge && <Badge tone={tone}>{badge}</Badge>}
      </View>
    </View>
  );
}

const answers = {
  waiting: ['Next_Waiting', 'warn'],
  going: ['Next_Going', 'good'],
  organizer: ['Next_Organizer', 'plain'],
} as const satisfies Record<HomeEvent['answer'], [TextKey, Tone]>;

function EventRow({ event }: { event: HomeEvent }) {
  const t = useText();
  const [badge, tone] = answers[event.answer];
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.eventId, date: event.date } })}
    >
      <NextRow
        at={event.start}
        title={event.title}
        note={[event.groupName, t.count('Next_PeopleGoing', event.going)].filter(Boolean).join(', ')}
        badge={t(badge)}
        tone={tone}
      />
    </Pressable>
  );
}

function MatchRow({ match }: { match: HomeMatch }) {
  const t = useText();
  return (
    <NextRow
      at={match.start ?? ''}
      title={match.teams.map((team) => team.name).join(' – ')}
      note={[match.league, match.bestOf && t('Next_BestOf', match.bestOf)].filter(Boolean).join(', ')}
    />
  );
}

function GroupsBlock() {
  const t = useText();
  const colors = useColors();
  const { queries, format } = useServer();
  return (
    <Section<HomeGroupCard[]>
      title="Block_groups"
      query={useQuery(queries.groups)}
      isEmpty={(data) => data.length === 0}
    >
      {(data) => (
        <Rows>
          {data.map((group) => (
            <View key={group.id} style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' }}>
              <Picture id={group.id} name={group.name} size={40} square />
              <View style={{ flex: 1 }}>
                <Txt bold lines={1}>
                  {group.name}
                </Txt>
                <Txt size="small" style={{ color: group.inVoice.length > 0 ? colors.mint : colors.muted }} lines={1}>
                  {group.inVoice.length > 0
                    ? t.count('Groups_InVoice', group.inVoice.length)
                    : group.eventTitle && group.eventStart
                      ? `${group.eventTitle}, ${format.day(group.eventStart)} ${format.time(group.eventStart)}`
                      : t.count('Members', group.members)}
                </Txt>
              </View>
            </View>
          ))}
        </Rows>
      )}
    </Section>
  );
}

function VoiceBlock() {
  const t = useText();
  const { queries, person } = useServer();
  return (
    <Section<HomeVoiceRoom[]> title="Block_voice" query={useQuery(queries.voice)} isEmpty={(data) => data.length === 0}>
      {(data) =>
        data.map((room) => (
          <Card key={room.id} style={{ gap: 10 }}>
            <Txt size="small" bold>
              {room.name}
            </Txt>
            {room.people.map((item) => (
              <View key={item.userId} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Picture id={item.userId} name={person(item.userId).name} url={person(item.userId).avatarUrl} />
                <View style={{ flex: 1 }}>
                  <Txt lines={1}>{person(item.userId).name}</Txt>
                  <Txt size="caption" tone="muted" lines={1}>
                    {item.game ?? t('Voice_Talking')}
                  </Txt>
                </View>
              </View>
            ))}
          </Card>
        ))
      }
    </Section>
  );
}

function FreeBlock() {
  const t = useText();
  const { queries, format } = useServer();
  return (
    <Section<HomeFree> title="Block_free" query={useQuery(queries.free)} isEmpty={(data) => data.people.length === 0}>
      {(data) => (
        <Card style={{ gap: 10 }}>
          <Avatars ids={data.people.map((item) => item.userId)} most={8} />
          {data.best && (
            <Txt size="small" tone="muted">
              {t.count(
                'Free_Best',
                data.bestCount,
                format.minutes(Math.round(data.best.start * 60) % 1440),
                format.minutes(Math.round(data.best.end * 60) % 1440),
                data.bestCount,
              )}
            </Txt>
          )}
        </Card>
      )}
    </Section>
  );
}
