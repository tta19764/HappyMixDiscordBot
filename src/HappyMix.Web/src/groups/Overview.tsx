import { useQuery } from '@tanstack/react-query';
import type { GroupPage as Group } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { LinkButton } from '@/components/ui';
import { GamePicture } from '@/games/GamePicture';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { Avatars, Loaded } from '@/plan/parts';
import { OpenVote } from '@/plan/VotesPage';
import { useServer } from '@/shell/ServerContext';
import { FreeBoard } from './PlanTab';
import { Block } from './parts';
import { StatsGlance } from './StatsTab';
import { type GroupTab, groupHref } from './tile';

/** What goes on in the group now. */
export function Overview({ group }: { group: Group }) {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const week = useQuery(queries.groupWeek(group.id));
  const { data: votes } = useQuery(queries.votes);
  const open = votes?.open.filter((vote) => vote.groupId === group.id) ?? [];
  const more = (tab: GroupTab, label: string) => (
    <LinkButton variant="quiet" href={groupHref(server.id, group.id, tab)} className="-mr-2 px-2">
      {label}
    </LinkButton>
  );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Loaded query={week} skeleton="h-96">
          {(data) => {
            const next = data.events.find((event) => event.date.status !== 'canceled');
            const today = data.days[0];
            return (
              <>
                <Block title={t('Grp_NextEvent')} aside={more('plan', t('Grp_AllEvents'))}>
                  {next ? (
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold wrap-anywhere">{next.title}</p>
                        <p className="text-small text-text-subtle">
                          {format.day(next.date.start)}, {format.time(next.date.start)}–{format.time(next.date.end)}.{' '}
                          {t('Ev_GoingOf', next.date.going, next.people.length)}
                        </p>
                      </div>
                      <Avatars ids={next.people.filter((item) => item.answer === true).map((item) => item.userId)} />
                      <LinkButton href={`/app/servers/${server.id}/events/${next.eventId}?date=${next.date.date}`}>
                        {t('Grp_OpenIt')}
                      </LinkButton>
                    </div>
                  ) : (
                    <p className="text-text-muted">{t('Next_Empty')}</p>
                  )}
                </Block>
                {today && (
                  <Block title={t('Grp_FreeToday')} aside={more('plan', t('Grp_AllDays'))}>
                    <FreeBoard
                      day={today}
                      events={data.events.filter((event) => format.dateOf(event.date.start) === data.today)}
                      total={group.memberCount}
                      max={6}
                    />
                  </Block>
                )}
              </>
            );
          }}
        </Loaded>
        <StatsGlance group={group} aside={more('stats', t('Stat_AllGames'))} />
      </div>
      <div className="space-y-4">
        <Block title={t('Grp_PlayingNow')}>
          {group.playing.length === 0 ? (
            <p className="text-text-muted">{t('Grp_NobodyPlays')}</p>
          ) : (
            <ul className="space-y-3">
              {group.playing.map((play) => {
                const { name, avatarUrl } = person(play.userId);
                return (
                  <li key={play.userId}>
                    <PersonButton id={play.userId} className="group/person flex w-full items-center gap-3">
                      <Avatar id={play.userId} name={name} url={avatarUrl} />
                      <span className="min-w-0 flex-1">
                        <PersonName id={play.userId} className="font-medium group-hover/person:underline" />
                        <span className="block truncate text-small text-text-subtle">
                          {play.game}, {format.duration(play.since)}
                        </span>
                      </span>
                      {play.imageUrl && <GamePicture url={play.imageUrl} className="w-16 rounded-[3px]" />}
                    </PersonButton>
                  </li>
                );
              })}
            </ul>
          )}
          {group.recent.length > 0 && (
            <ul className="mt-4 space-y-1 border-t border-border pt-3 text-small text-text-subtle">
              {group.recent.slice(0, 5).map((play) => (
                <li key={`${play.userId}-${play.since}`} className="flex items-center gap-2">
                  {play.imageUrl && <GamePicture url={play.imageUrl} className="w-10 rounded-[3px]" />}
                  <span className="min-w-0">
                    {person(play.userId).name}: {play.game}, {format.ago(play.until ?? play.since)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Block>
        {open.map((vote) => (
          <OpenVote key={vote.pollId} vote={vote} coins={votes?.coins ?? null} />
        ))}
      </div>
    </div>
  );
}
