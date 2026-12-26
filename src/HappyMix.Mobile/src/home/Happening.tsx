import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { HomeBirthday, HomeEpisode, HomeHappening, HomeMatch, HomeTitle } from '@/api/generated';
import type { IconName } from '@/components/icons';
import { birthdayText, gameName, titleKeys, titleLine } from '@/home/words';
import { MapBadge } from '../logos';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Card, Icon, Picture, type Tone, Txt } from '../ui';
import { Section } from './Section';

/** Live matches, new episodes, birthdays and titles, side by side. */
export function HappeningBlock() {
  const { queries } = useServer();
  return (
    <Section<HomeHappening>
      title="Block_happening"
      query={useQuery(queries.happening)}
      isEmpty={(data) => data.live.length + data.episodes.length + data.titles.length + data.birthdays.length === 0}
    >
      {(data) => (
        <Slider>
          {data.live.map((match) => (
            <MatchCard key={`match-${match.id}`} match={match} />
          ))}
          {data.episodes.map((episode) => (
            <EpisodeCard key={`episode-${episode.groupId}-${episode.title}`} episode={episode} />
          ))}
          {data.birthdays.map((birthday) => (
            <BirthdayCard key={`birthday-${birthday.userId}`} birthday={birthday} />
          ))}
          {data.titles.map((title) => (
            <TitleCard key={`title-${title.kind}`} title={title} />
          ))}
        </Slider>
      )}
    </Section>
  );
}

/** Cards one swipes through, to the edges of the screen. */
export const Slider = ({ children }: { children: ReactNode }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    style={{ marginHorizontal: -16 }}
    contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}
  >
    {children}
  </ScrollView>
);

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
    <Card style={{ width: 290, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={icon} size={18} />
        <Txt size="caption" tone="muted" style={{ flex: 1 }}>
          {label}
        </Txt>
        <Badge tone={tone}>{badge}</Badge>
      </View>
      {children}
    </Card>
  );
}

function MatchCard({ match }: { match: HomeMatch }) {
  const t = useText();
  const colors = useColors();
  const best = Math.max(...match.teams.map((team) => team.score ?? 0));
  const map = match.mapNumber && `${t('Happening_Map', match.mapNumber)}${match.mapName ? `, ${match.mapName}` : ''}.`;
  return (
    <Frame icon="shield" label={t('Happening_Match', gameName(match.game))} badge={t('Happening_Live')} tone="bad">
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/esports', params: { game: match.game } })}
        style={{ gap: 6 }}
      >
        {match.teams.map((team) => {
          const score = team.score ?? 0;
          return (
            <View key={team.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Picture id={team.name} name={team.name} url={team.logoUrl} size={30} square />
              <Txt size="heading" lines={1} style={{ flex: 1, color: score < best ? colors.muted : colors.text }}>
                {team.name}
              </Txt>
              <Txt size="heading" style={{ color: best > 0 && score === best ? colors.mint : colors.muted }}>
                {score}
              </Txt>
            </View>
          );
        })}
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MapBadge name={match.mapName} size={24} />
        <Txt size="small" tone="muted" style={{ flex: 1 }}>
          {[map || match.league, match.bet && t('Happening_Bet', t.count('Coins', match.bet.amount), match.bet.team)]
            .filter(Boolean)
            .join(' ')}
        </Txt>
      </View>
    </Frame>
  );
}

function EpisodeCard({ episode }: { episode: HomeEpisode }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Frame icon="clips" label={t('Happening_Episode')} badge={format.ago(episode.airsAt)} tone="info">
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {episode.imageUrl && (
          <Image
            source={{ uri: episode.imageUrl }}
            contentFit="cover"
            accessible={false}
            style={{ width: 56, height: 84, borderRadius: 6 }}
          />
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Txt size="heading" lines={2}>
            {t('Happening_EpisodeOut', episode.title, episode.season, episode.episode)}
          </Txt>
          <Txt size="small" tone="muted">
            {t('Happening_StoppedAt', episode.groupName, episode.atSeason, episode.atEpisode)}
          </Txt>
        </View>
      </View>
      <Button
        onPress={() => router.push({ pathname: '/group/[id]', params: { id: episode.groupId, tab: 'watchlist' } })}
      >
        {t('Happening_Watchlist')}
      </Button>
    </Frame>
  );
}

function Hero({ id, title, note }: { id: string; title: string; note: string }) {
  const { person } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/person/[id]', params: { id } })}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <Picture id={id} name={name} url={avatarUrl} size={40} />
      <View style={{ flex: 1 }}>
        <Txt size="heading" lines={2}>
          {title}
        </Txt>
        <Txt size="small" tone="muted">
          {note}
        </Txt>
      </View>
    </Pressable>
  );
}

function TitleCard({ title }: { title: HomeTitle }) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <Frame icon="trophy" label={t('Happening_Title')} badge={t('Needs_New')} tone="warn">
      <Hero
        id={title.userId}
        title={`${person(title.userId).name}: ${t(titleKeys[title.kind])}`}
        note={titleLine(t, format, title)}
      />
    </Frame>
  );
}

function BirthdayCard({ birthday }: { birthday: HomeBirthday }) {
  const t = useText();
  const { person, format } = useServer();
  // Noon, so no time zone moves it to another day.
  const day = `${birthday.date}T12:00:00Z`;
  return (
    <Frame
      icon="cake"
      label={t('Happening_Birthday')}
      badge={format.day(day)}
      tone={birthday.inDays === 0 ? 'warn' : 'plain'}
    >
      <Hero
        id={birthday.userId}
        title={birthdayText(t, birthday, person(birthday.userId).name, format.dayMonth(day))}
        note={t('Happening_BirthdayHelp')}
      />
    </Frame>
  );
}
