import type { ReactNode } from 'react';
import type { HomeBirthday, HomeEpisode, HomeHappening, HomeMatch, HomeTitle } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { MapBadge } from '@/components/Logos';
import { Slider } from '@/components/Slider';
import { Badge, Card, LinkButton, type Tone } from '@/components/ui';
import { TeamLogo } from '@/esports/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { useServer } from '@/shell/ServerContext';
import { Poster } from './Poster';
import { useSlidersMove } from './useSlidersMove';
import { birthdayText, gameName, titleKeys, titleLine } from './words';

export function HappeningBlock({ data }: { data: HomeHappening }) {
  const t = useText();
  const items = [
    ...data.live.map((match) => ({ key: `match-${match.id}`, content: <MatchCard match={match} /> })),
    ...data.episodes.map((episode) => ({
      key: `episode-${episode.groupId}-${episode.title}`,
      content: <EpisodeCard episode={episode} />,
    })),
    ...data.birthdays.map((birthday) => ({
      key: `birthday-${birthday.userId}`,
      content: <BirthdayCard birthday={birthday} />,
    })),
    ...data.titles.map((title) => ({ key: `title-${title.kind}`, content: <TitleCard title={title} /> })),
  ];
  return (
    <Slider
      title={t('Block_happening')}
      items={items}
      autoMove={useSlidersMove()}
      itemClass="w-[84%] max-w-82.5 md:w-82.5"
    />
  );
}

function Frame({
  icon,
  label,
  badge,
  tone,
  children,
}: {
  icon: IconName;
  label: string;
  badge: string;
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <Card className="icon-host flex min-h-46 w-full flex-col p-5">
      <div className="mb-3 flex items-center gap-2.5 text-caption text-text-muted">
        <Icon name={icon} className="size-4.5" />
        <span className="flex-1">{label}</span>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      {children}
    </Card>
  );
}

function MatchCard({ match }: { match: HomeMatch }) {
  const t = useText();
  const { server } = useServer();
  const best = Math.max(...match.teams.map((team) => team.score ?? 0));
  const map = match.mapNumber && `${t('Happening_Map', match.mapNumber)}${match.mapName ? `, ${match.mapName}` : ''}.`;
  return (
    <Frame icon="shield" label={t('Happening_Match', gameName(match.game))} badge={t('Happening_Live')} tone="live">
      <a
        href={`/app/servers/${server.id}/esports/${match.game}`}
        className="space-y-1.5"
        aria-label={match.teams.map((team) => `${team.name} ${team.score ?? 0}`).join(', ')}
      >
        {match.teams.map((team) => (
          <span
            key={team.name}
            className={cn('flex items-center gap-3', (team.score ?? 0) < best && 'text-text-muted')}
          >
            <TeamLogo team={{ name: team.name, acronym: null, imageUrl: team.logoUrl }} />
            <span className="flex-1 truncate text-heading font-semibold">{team.name}</span>
            <span className={cn('font-mono text-2xl/7.5', best > 0 && team.score === best && 'text-mint')}>
              {team.score ?? 0}
            </span>
          </span>
        ))}
      </a>
      <p className="mt-auto flex items-center gap-2 pt-3 text-small text-text-muted">
        <MapBadge name={match.mapName} className="size-6" />
        <span>
          {map || match.league} {match.bet && t('Happening_Bet', t.count('Coins', match.bet.amount), match.bet.team)}
        </span>
      </p>
    </Frame>
  );
}

function EpisodeCard({ episode }: { episode: HomeEpisode }) {
  const t = useText();
  const { server, format } = useServer();
  return (
    <Frame icon="clips" label={t('Happening_Episode')} badge={format.ago(episode.airsAt)} tone="info">
      <div className="flex gap-3">
        {episode.imageUrl && <Poster url={episode.imageUrl} className="w-14" />}
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-heading font-semibold">
            {t('Happening_EpisodeOut', episode.title, episode.season, episode.episode)}
          </h3>
          <p className="mt-1 text-small text-text-muted">
            {t('Happening_StoppedAt', episode.groupName, episode.atSeason, episode.atEpisode)}
          </p>
        </div>
      </div>
      <div className="mt-auto pt-3">
        <LinkButton href={`/groups/${server.id}/${episode.groupId}#watchlist`}>{t('Happening_Watchlist')}</LinkButton>
      </div>
    </Frame>
  );
}

function Hero({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { person } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <PersonButton id={id} className="my-auto flex items-center gap-3">
      <Avatar id={id} name={name} url={avatarUrl} />
      <span className="min-w-0">
        <span className="line-clamp-2 text-heading font-semibold">{title}</span>
        <span className="block text-small text-text-muted">{children}</span>
      </span>
    </PersonButton>
  );
}

function TitleCard({ title }: { title: HomeTitle }) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <Frame icon="trophy" label={t('Happening_Title')} badge={t('Needs_New')} tone="warn">
      <Hero id={title.userId} title={`${person(title.userId).name}: ${t(titleKeys[title.kind])}`}>
        {titleLine(t, format, title)}
      </Hero>
    </Frame>
  );
}

function BirthdayCard({ birthday }: { birthday: HomeBirthday }) {
  const t = useText();
  const { person, format } = useServer();
  const { name } = person(birthday.userId);
  // Noon, so no time zone moves it to another day.
  const day = `${birthday.date}T12:00:00Z`;
  return (
    <Frame
      icon="cake"
      label={t('Happening_Birthday')}
      badge={format.day(day)}
      tone={birthday.inDays === 0 ? 'warn' : 'plain'}
    >
      <Hero id={birthday.userId} title={birthdayText(t, birthday, name, format.dayMonth(day))}>
        {t('Happening_BirthdayHelp')}
      </Hero>
    </Frame>
  );
}
