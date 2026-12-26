import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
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
import { votesOnMaps } from '@/components/pictured';
import { groupImage } from '@/groups/rules';
import { listNeeds, type Need } from '@/home/listNeeds';
import { gameName, showsRiotRank } from '@/home/words';
import { optionLabel, useChange, useEventAnswer, useVote } from '../../../src/changes';
import { GoingButtons } from '../../../src/GoingButtons';
import { RiotNotice } from '../../../src/games/Rank';
import { type Block, isBlock } from '../../../src/home/blocks';
import { ClipsBlock } from '../../../src/home/Clips';
import { HappeningBlock } from '../../../src/home/Happening';
import { Section } from '../../../src/home/Section';
import { SoundpadBlock } from '../../../src/home/Soundpad';
import { WeekBlock } from '../../../src/home/Week';
import { YoursBlock } from '../../../src/home/Yours';
import { MapBadge, PlayedGame } from '../../../src/logos';
import { useServer, useText } from '../../../src/server';
import type { TextKey } from '../../../src/text';
import { useColors } from '../../../src/theme';
import {
  Badge,
  Button,
  Card,
  IconButton,
  Loaded,
  PersonRow,
  Picture,
  Rows,
  Screen,
  type Tone,
  Txt,
} from '../../../src/ui';

export default function Home() {
  const t = useText();
  const cache = useQueryClient();
  const { queries, session, person, format } = useServer();
  const layout = useQuery(queries.layout);
  const { data: needs } = useQuery(queries.needs);
  const hidden = new Set(layout.data?.hidden);
  const { data: yours } = useQuery({ ...queries.yours, enabled: !!layout.data && !hidden.has('yours') });
  const hour = format.hourNow();
  const greeting =
    hour >= 5 && hour < 12 ? 'Greeting_Morning' : hour >= 12 && hour < 18 ? 'Greeting_Day' : 'Greeting_Evening';
  const waiting = needs && listNeeds(needs).length;
  return (
    <Screen onRefresh={() => cache.invalidateQueries({ queryKey: [...queries.key, 'home'] })}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Txt size="title">{t(greeting, person(session.userId).name)}</Txt>
          {waiting !== undefined && (
            <Txt size="small" tone="muted">
              {waiting === 0 ? t('Waiting_zero') : t.count('Waiting', waiting)}
            </Txt>
          )}
        </View>
        <IconButton icon="search" label={t('Search')} onPress={() => router.push('/search')} />
        <Bell />
      </View>
      <Loaded query={layout}>
        {({ order }) => {
          const shown = order.filter(isBlock).filter((key) => !hidden.has(key));
          return shown.length === 0 ? (
            <Txt tone="muted">{t('Home_Empty')}</Txt>
          ) : (
            shown.map((key) => <HomeBlock key={key} block={key} hidden={hidden} />)
          );
        }}
      </Loaded>
      {layout.data && (
        <Button kind="quiet" icon="pencil" onPress={() => router.push('/edit-home')}>
          {t('EditHome')}
        </Button>
      )}
      {showsRiotRank(yours, hidden) && <RiotNotice />}
    </Screen>
  );
}

function Bell() {
  const t = useText();
  const colors = useColors();
  const { queries } = useServer();
  const { data } = useQuery(queries.notices);
  const unread = data?.unread ?? 0;
  return (
    <View>
      <IconButton
        icon="bell"
        label={unread > 0 ? t.count('Notices_New', unread) : t('Notices')}
        onPress={() => router.push('/notices')}
      />
      {unread > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 2,
            right: 0,
            minWidth: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            alignItems: 'center',
            backgroundColor: colors.warn,
          }}
        >
          <Txt size="caption" bold style={{ color: colors.bg }}>
            {unread > 99 ? '99+' : unread}
          </Txt>
        </View>
      )}
    </View>
  );
}

function HomeBlock({ block, hidden }: { block: Block; hidden: ReadonlySet<string> }) {
  switch (block) {
    case 'yours':
      return <YoursBlock hidden={hidden} />;
    case 'needs':
      return <NeedsBlock />;
    case 'happening':
      return <HappeningBlock />;
    case 'next':
      return <NextBlock />;
    case 'groups':
      return <GroupsBlock />;
    case 'week':
      return <WeekBlock />;
    case 'voice':
      return <VoiceBlock />;
    case 'soundpad':
      return <SoundpadBlock />;
    case 'free':
      return <FreeBlock />;
    case 'clips':
      return <ClipsBlock />;
  }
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
  const maps = votesOnMaps(vote.options);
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
              icon={
                option.imageUrl ? (
                  <Image
                    source={{ uri: option.imageUrl }}
                    contentFit="cover"
                    accessible={false}
                    style={{ width: 24, height: 34, borderRadius: 3 }}
                  />
                ) : maps ? (
                  <MapBadge name={option.label} size={26} />
                ) : undefined
              }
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
      link={['Ev_AllEvents', '/events']}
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

function NextRow({
  at,
  title,
  note,
  badge,
  tone,
  picture,
}: {
  at: string;
  title: string;
  note: string;
  badge?: string;
  tone?: Tone;
  picture?: ReactNode;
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
      {picture}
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
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/esports', params: { game: match.game } })}
    >
      <NextRow
        at={match.start ?? ''}
        title={match.teams.map((team) => team.name).join(' – ')}
        picture={
          match.teams.some((team) => team.logoUrl) && (
            <View style={{ gap: 4 }}>
              {match.teams.map((team) => (
                <Picture key={team.name} id={team.name} name={team.name} url={team.logoUrl} size={22} square />
              ))}
            </View>
          )
        }
        note={[gameName(match.game), match.league, match.bestOf && t('Next_BestOf', match.bestOf)]
          .filter(Boolean)
          .join(', ')}
        badge={match.bet ? t('Next_BetOn', t.count('Coins', match.bet.amount), match.bet.team) : undefined}
      />
    </Pressable>
  );
}

function GroupsBlock() {
  const t = useText();
  const colors = useColors();
  const { server, queries, format } = useServer();
  return (
    <Section<HomeGroupCard[]>
      title="Block_groups"
      link={['Groups_All', '/groups']}
      query={useQuery(queries.groups)}
      isEmpty={() => false}
    >
      {(data) =>
        data.length === 0 ? (
          <Card style={{ gap: 12 }}>
            <Txt tone="muted">{t('Groups_Empty')}</Txt>
            <Button onPress={() => router.push('/groups')}>{t('Groups_Find')}</Button>
          </Card>
        ) : (
          <Rows>
            {data.map((group) => (
              <Pressable
                key={group.id}
                accessibilityRole="link"
                onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
                style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center' }}
              >
                <Picture id={group.id} name={group.name} url={groupImage(server.id, group)} size={40} square />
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
              </Pressable>
            ))}
          </Rows>
        )
      }
    </Section>
  );
}

function VoiceBlock() {
  const t = useText();
  const { queries, format } = useServer();
  return (
    <Section<HomeVoiceRoom[]> title="Block_voice" query={useQuery(queries.voice)} isEmpty={(data) => data.length === 0}>
      {(data) =>
        data.map((room) => (
          <Card key={room.id} style={{ gap: 10 }}>
            <Txt size="small" bold>
              {room.name}
            </Txt>
            {room.people.map((item) => {
              const since = item.gameSince ?? item.joinedAt;
              return (
                <PersonRow
                  key={item.userId}
                  id={item.userId}
                  note={[item.game ?? t('Voice_Talking'), since && format.duration(since)].filter(Boolean).join(', ')}
                >
                  <PlayedGame url={item.gameImageUrl} />
                </PersonRow>
              );
            })}
          </Card>
        ))
      }
    </Section>
  );
}

function FreeBlock() {
  const t = useText();
  const { queries, format } = useServer();
  const at = (hours: number) => format.minutes(Math.round(hours * 60) % 1440);
  return (
    <Section<HomeFree>
      title="Block_free"
      link={['Availability', '/hours']}
      query={useQuery(queries.free)}
      isEmpty={(data) => data.people.length === 0}
    >
      {(data) => {
        const more = data.total - data.people.length;
        return (
          <Card style={{ gap: 10 }}>
            {data.people.map(({ userId, spans }) => (
              <PersonRow
                key={userId}
                id={userId}
                note={spans.map((span) => t('Free_Range', at(span.start), at(span.end))).join(', ')}
              />
            ))}
            {data.best && (
              <Txt size="small" tone="mint">
                {t.count('Free_Best', data.bestCount, at(data.best.start), at(data.best.end), data.bestCount)}
              </Txt>
            )}
            {more > 0 && (
              <Txt size="small" tone="muted">
                {t.count('Free_More', more)}
              </Txt>
            )}
          </Card>
        );
      }}
    </Section>
  );
}
