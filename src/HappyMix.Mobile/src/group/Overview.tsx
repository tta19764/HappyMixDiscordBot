import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import type { GroupPage, PlanVote } from '@/api/generated';
import { PlayedGame } from '../logos';
import { useServer, useText } from '../server';
import { Loaded, PersonRow, Section, Txt } from '../ui';
import { VoteCard } from '../VoteCard';
import { FreeBoard } from './Plan';

/** What goes on in the group now. */
export function Overview({ group, votes = [] }: { group: GroupPage; votes?: PlanVote[] }) {
  const t = useText();
  const { queries, person, format } = useServer();
  return (
    <>
      <Loaded query={useQuery(queries.groupWeek(group.id))}>
        {(week) => {
          const next = week.events.find((event) => event.date.status !== 'canceled');
          const today = week.days[0];
          return (
            <>
              <Section title={t('Grp_NextEvent')}>
                {next ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() =>
                      router.push({ pathname: '/event/[id]', params: { id: next.eventId, date: next.date.date } })
                    }
                  >
                    <Txt bold>{next.title}</Txt>
                    <Txt size="small" tone="muted">
                      {`${format.day(next.date.start)}, ${format.time(next.date.start)}–${format.time(next.date.end)} · ${t('Ev_GoingOf', next.date.going, next.people.length)}`}
                    </Txt>
                  </Pressable>
                ) : (
                  <Txt tone="muted">{t('Next_Empty')}</Txt>
                )}
              </Section>
              {today && (
                <Section title={t('Grp_FreeToday')}>
                  <FreeBoard day={today} total={group.memberCount} most={6} />
                </Section>
              )}
            </>
          );
        }}
      </Loaded>
      <Section title={t('Grp_PlayingNow')}>
        {group.playing.length === 0 && <Txt tone="muted">{t('Grp_NobodyPlays')}</Txt>}
        {group.playing.map((play) => (
          <PersonRow key={play.userId} id={play.userId} note={`${play.game}, ${format.duration(play.since)}`}>
            <PlayedGame url={play.imageUrl} />
          </PersonRow>
        ))}
        {group.recent.slice(0, 5).map((play) => (
          <Txt key={`${play.userId}-${play.since}`} size="small" tone="subtle">
            {`${person(play.userId).name}: ${play.game}, ${format.ago(play.until ?? play.since)}`}
          </Txt>
        ))}
      </Section>
      {votes
        .filter((vote) => vote.groupId === group.id)
        .map((vote) => (
          <VoteCard key={vote.pollId} vote={vote} />
        ))}
    </>
  );
}
