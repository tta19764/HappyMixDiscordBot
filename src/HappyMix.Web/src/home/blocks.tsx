import type { ReactNode } from 'react';
import type {
  HomeClip,
  HomeEvent,
  HomeFree,
  HomeGroupCard,
  HomeMatch,
  HomeNext,
  HomeVoiceRoom,
  HomeWeekBoard,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Slider } from '@/components/Slider';
import { Badge, Bar, Card, LinkButton, type Tone } from '@/components/ui';
import { TeamLogo } from '@/esports/parts';
import { GamePicture } from '@/games/GamePicture';
import { GroupTile } from '@/groups/tile';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { useServer } from '@/shell/ServerContext';
import { HeaderLink, Section } from './Section';
import { useSlidersMove } from './useSlidersMove';
import { boardNames, boardScore, gameName } from './words';

const stripes = ['bg-c-coral', 'bg-c-violet', 'bg-c-pink', 'bg-c-mint', 'bg-c-amber'];

export function NextBlock({ data }: { data: HomeNext }) {
  const t = useText();
  const { server } = useServer();
  const rows = [
    ...data.events.map((event) => ({
      at: event.start,
      key: `${event.eventId}-${event.date}`,
      row: <EventRow event={event} />,
    })),
    ...data.matches.map((match) => ({
      at: match.start ?? '',
      key: `match-${match.id}`,
      row: <MatchRow match={match} />,
    })),
  ]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, 5);
  return (
    <Section title="Block_next" aside={<HeaderLink href={`/events/${server.id}`}>{t('Ev_AllEvents')}</HeaderLink>}>
      <Card>
        <ul className="divide-y divide-border">
          {rows.map(({ key, row }) => (
            <li key={key}>{row}</li>
          ))}
        </ul>
      </Card>
    </Section>
  );
}

function NextRow({
  at,
  href,
  stripe,
  title,
  note,
  badge,
  tone,
  picture,
}: {
  at: string;
  href: string;
  stripe: string | undefined;
  title: string;
  note: string;
  badge: string | undefined;
  tone: Tone;
  picture?: ReactNode;
}) {
  const { format } = useServer();
  return (
    <AppLink
      href={href}
      className="flex min-h-16 items-center gap-4 px-4 py-3 transition-colors duration-120 hover:bg-hover md:px-5"
    >
      <span className="w-20 shrink-0">
        <time dateTime={at} className="block font-mono text-small">
          {format.time(at)}
        </time>
        <span className="block text-caption text-text-muted">{format.day(at)}</span>
      </span>
      <span className={cn('h-9 w-0.75 shrink-0', stripe)} />
      {picture}
      <span className="flex min-w-0 flex-1 flex-col items-start gap-x-4 gap-y-1.5 md:flex-row md:items-center">
        <span className="w-full min-w-0 md:flex-1">
          <span className="block truncate font-medium">{title}</span>
          <span className="block truncate text-small text-text-muted">{note}</span>
        </span>
        {badge && <Badge tone={tone}>{badge}</Badge>}
      </span>
    </AppLink>
  );
}

function EventRow({ event }: { event: HomeEvent }) {
  const t = useText();
  const { server } = useServer();
  const status = {
    waiting: ['Next_Waiting', 'warn'],
    going: ['Next_Going', 'good'],
    organizer: ['Next_Organizer', 'plain'],
  } as const;
  const [badge, tone] = status[event.answer];
  const sum = [...event.eventId].reduce((total, char) => total + char.charCodeAt(0), 0);
  return (
    <NextRow
      at={event.start}
      href={`/events/${server.id}/${event.eventId}?date=${event.date}`}
      stripe={stripes[sum % stripes.length]}
      title={event.title}
      note={[event.groupName, t.count('Next_PeopleGoing', event.going)].filter(Boolean).join(', ')}
      badge={t(badge)}
      tone={tone}
    />
  );
}

function MatchRow({ match }: { match: HomeMatch }) {
  const t = useText();
  const { server } = useServer();
  if (!match.start) return null;
  return (
    <NextRow
      at={match.start}
      href={`/app/servers/${server.id}/esports/${match.game}`}
      stripe="bg-c-sky"
      picture={
        match.teams.some((team) => team.logoUrl) && (
          <span className="flex shrink-0 gap-1.5 max-md:flex-col">
            {match.teams.map((team) => (
              <TeamLogo
                key={team.name}
                team={{ name: team.name, acronym: null, imageUrl: team.logoUrl }}
                className="size-7 max-md:size-5"
              />
            ))}
          </span>
        )
      }
      title={match.teams.map((team) => team.name).join(' – ')}
      note={[gameName(match.game), match.league, match.bestOf && t('Next_BestOf', match.bestOf)]
        .filter(Boolean)
        .join(', ')}
      badge={match.bet ? t('Next_BetOn', t.count('Coins', match.bet.amount), match.bet.team) : undefined}
      tone="plain"
    />
  );
}

export function GroupsBlock({ data }: { data: HomeGroupCard[] }) {
  const t = useText();
  const { server } = useServer();
  return (
    <Section title="Block_groups" aside={<HeaderLink href={`/groups/${server.id}`}>{t('Groups_All')}</HeaderLink>}>
      {data.length === 0 ? (
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <p className="flex-1 text-text-muted">{t('Groups_Empty')}</p>
          <LinkButton href={`/groups/${server.id}`}>{t('Groups_Find')}</LinkButton>
        </Card>
      ) : (
        <ul
          className={cn(
            'grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4',
            data.length !== 2 && data.length !== 4 && 'xl:grid-cols-3',
          )}
        >
          {data.slice(0, 6).map((group) => (
            <li key={group.id} className="flex">
              <GroupCard group={group} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function GroupCard({ group }: { group: HomeGroupCard }) {
  const t = useText();
  const { server, format } = useServer();
  const href = `/groups/${server.id}/${group.id}`;
  const watching =
    group.watchTitle &&
    t(
      'Groups_Watching',
      `${group.watchTitle}${group.watchEpisode ? `, S${group.watchSeason} E${group.watchEpisode}` : ''}`,
    );
  const event =
    group.eventTitle &&
    group.eventStart &&
    `${group.eventTitle}, ${format.day(group.eventStart)} ${format.time(group.eventStart)}`;
  const lines = [event, watching, group.games.join(', '), t.count('Members', group.members)]
    .filter((line): line is string => Boolean(line))
    .slice(0, 2);
  return (
    <Card className="flex w-full transition-colors duration-120 hover:border-border-hover">
      <AppLink href={href} className="min-w-0 flex-1 rounded-card p-4">
        <span className="mb-3 flex items-center gap-3">
          <GroupTile server={server.id} group={group} />
          <span className="min-w-0">
            <span className="block truncate font-medium">{group.name}</span>
            <span className={cn('block text-caption', group.inVoice.length > 0 ? 'text-mint' : 'text-text-muted')}>
              {group.inVoice.length > 0 ? t.count('Groups_InVoice', group.inVoice.length) : t('Groups_Quiet')}
            </span>
          </span>
        </span>
        {lines.map((line, index) => (
          <span key={line} className={cn('mt-1 block truncate text-small', index > 0 && 'text-text-muted')}>
            {line}
          </span>
        ))}
      </AppLink>
    </Card>
  );
}

export function WeekBlock({ data }: { data: HomeWeekBoard[] }) {
  const t = useText();
  const { server, person, format } = useServer();
  return (
    <Section
      title="Block_week"
      aside={<HeaderLink href={`/app/servers/${server.id}/leaderboard`}>{t('Week_Leaderboard')}</HeaderLink>}
    >
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-3">
        {data.map((board) => {
          const best = Math.max(...board.top.map((rank) => rank.score), 1);
          return (
            <li key={board.kind}>
              <Card className="h-full p-4">
                <h3 className="mb-3 text-caption text-text-muted">{t(boardNames[board.kind])}</h3>
                <ol className="space-y-3">
                  {board.top.map((rank) => (
                    <li key={rank.userId}>
                      <span className="mb-1 flex gap-2 text-small">
                        <PersonButton
                          id={rank.userId}
                          className={cn('flex-1 truncate hover:underline', rank.isMe && 'font-medium text-c-sky')}
                        >
                          {rank.isMe ? t('You') : person(rank.userId).name}
                          {rank.place > 3 && `, ${t('Week_Place', rank.place)}`}
                        </PersonButton>
                        <span className="font-mono">{boardScore(format, board, rank.score)}</span>
                      </span>
                      <Bar value={rank.score / best} tone={rank.isMe ? 'info' : 'plain'} />
                    </li>
                  ))}
                </ol>
              </Card>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function VoiceBlock({ data }: { data: HomeVoiceRoom[] }) {
  const t = useText();
  const { person, format } = useServer();
  const people = data.flatMap((room) => room.people);
  return (
    <Section title="Block_voice">
      {/* On a phone, one row says enough. */}
      <Card className="flex items-center gap-3 p-4 md:hidden">
        <Icon name="voice" className="text-mint" />
        <span className="min-w-0 flex-1">
          <span className="block text-small font-medium">{t.count('Voice_People', people.length)}</span>
          <span className="block truncate text-caption text-text-muted">
            {data.map((room) => room.name).join(', ')}
          </span>
        </span>
        <span className="flex -space-x-1.5">
          {people.slice(0, 4).map(({ userId }) => {
            const { name, avatarUrl } = person(userId);
            return <Avatar key={userId} id={userId} name={name} url={avatarUrl} className="ring-2 ring-surface" />;
          })}
        </span>
      </Card>
      <Card className="space-y-4 p-4 max-md:hidden">
        {data.map((room) => (
          <div key={room.id}>
            <h3 className="icon-host mb-2 flex items-center gap-2 text-small font-medium">
              <Icon name="voice" className="size-4.5 text-mint" />
              <span className="flex-1 truncate">{room.name}</span>
              <span className="text-text-muted">{room.people.length}</span>
            </h3>
            <ul className="space-y-1">
              {room.people.map((item) => {
                const { name, avatarUrl } = person(item.userId);
                const since = item.gameSince ?? item.joinedAt;
                return (
                  <li key={item.userId} className="arrive">
                    <PersonButton
                      id={item.userId}
                      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-1 hover:bg-hover"
                    >
                      <Avatar id={item.userId} name={name} url={avatarUrl} />
                      <span className="min-w-0 flex-1">
                        <PersonName id={item.userId} className="text-small" />
                        <span className="block truncate text-caption text-text-muted">
                          {item.game ?? t('Voice_Talking')}
                          {since && `, ${format.duration(since)}`}
                        </span>
                      </span>
                      {item.gameImageUrl && <GamePicture url={item.gameImageUrl} className="w-14 rounded-[3px]" />}
                    </PersonButton>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </Card>
    </Section>
  );
}

export function FreeBlock({ data }: { data: HomeFree }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const length = data.to - data.from;
  const more = data.total - data.people.length;
  return (
    <Section
      title="Block_free"
      aside={<span className="text-small text-text-subtle">{`${data.from}:00–${data.to}:00`}</span>}
    >
      <Card className="p-4">
        <ul className="space-y-3">
          {data.people.map(({ userId, spans }) => {
            const { name, avatarUrl } = person(userId);
            return (
              <li key={userId} className="flex items-center gap-3">
                <PersonButton id={userId} tabIndex={-1} aria-hidden="true" className="rounded-full">
                  <Avatar id={userId} name={name} url={avatarUrl} />
                </PersonButton>
                <span className="min-w-0 flex-1">
                  <span className="mb-1.5 flex gap-2 text-small">
                    <PersonButton id={userId} className="flex-1 truncate hover:underline">
                      {userId === session.userId ? t('You') : <PersonName id={userId} />}
                    </PersonButton>
                    <span className="text-caption text-text-muted">
                      {spans
                        .map((span) => t('Free_Range', format.clock(span.start), format.clock(span.end)))
                        .join(', ')}
                    </span>
                  </span>
                  <span className="relative block h-1.5 overflow-hidden rounded-full bg-surface-2">
                    {spans.map((span) => (
                      <span
                        key={span.start}
                        className="bar-in absolute inset-y-0 rounded-full bg-mint-fill"
                        style={{
                          left: `${((span.start - data.from) / length) * 100}%`,
                          width: `${((span.end - span.start) / length) * 100}%`,
                        }}
                      />
                    ))}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
        {(data.best || more > 0) && (
          <p className="mt-3 text-small text-text-muted">
            {data.best && (
              <span className="font-medium text-mint">
                {t.count(
                  'Free_Best',
                  data.bestCount,
                  format.clock(data.best.start),
                  format.clock(data.best.end),
                  data.bestCount,
                )}
              </span>
            )}{' '}
            {more > 0 && (
              <AppLink href={`/availability/${server.id}`} className="hover:text-text hover:underline">
                {t.count('Free_More', more)}
              </AppLink>
            )}
          </p>
        )}
      </Card>
    </Section>
  );
}

export function ClipsBlock({ data }: { data: HomeClip[] }) {
  const t = useText();
  const { server } = useServer();
  return (
    <Slider
      title={t('Block_clips')}
      link={<HeaderLink href={`/app/servers/${server.id}/clips`}>{t('Clips_All')}</HeaderLink>}
      items={data.map((clip) => ({ key: clip.id, content: <ClipCard clip={clip} /> }))}
      autoMove={useSlidersMove()}
      itemClass="w-[72%] max-w-65 md:w-65"
    />
  );
}

function ClipCard({ clip }: { clip: HomeClip }) {
  const t = useText();
  const { person, format } = useServer();
  const { name } = person(clip.authorId);
  const length = clip.lengthSeconds;
  return (
    <Card className="flex w-full overflow-hidden transition-colors duration-120 hover:border-border-hover">
      <a
        href={clip.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('Clips_Open', clip.game, name)}
        className="icon-host min-w-0 flex-1 rounded-card"
      >
        <span className="relative block aspect-video bg-surface-2">
          {clip.imageUrl && (
            <img
              src={clip.imageUrl}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          )}
          <span
            className={cn(
              'absolute inset-x-0 bottom-0 flex items-center justify-between px-3 pt-8 pb-2 text-caption',
              clip.imageUrl ? 'bg-linear-to-t from-black/70 to-transparent text-white' : 'text-text-muted',
            )}
          >
            <Icon name="clips" />
            {length !== null && `${Math.floor(length / 60)}:${String(Math.round(length % 60)).padStart(2, '0')}`}
          </span>
        </span>
        <span className="block px-4 py-3">
          <span className="block truncate font-medium">{clip.game}</span>
          <span className="flex gap-2 text-small text-text-muted">
            <span className="min-w-0 flex-1 truncate">
              {name}, {format.ago(clip.postedAt)}
            </span>
            {clip.favorite && (
              <span title={t('Clips_Favorite')} className="text-warn">
                ★
              </span>
            )}
          </span>
        </span>
      </a>
    </Card>
  );
}
