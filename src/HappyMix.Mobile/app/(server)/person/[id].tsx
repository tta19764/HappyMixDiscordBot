import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { MemberCard, MemberProfilePage } from '@/api/generated';
import { groupImage } from '@/groups/rules';
import { Badges, NowLines, RankFacts, scoreText } from '../../../src/person';
import { useServer, useText } from '../../../src/server';
import { type Colors, colorOf, useColors } from '../../../src/theme';
import {
  BackButton,
  Badge,
  Card,
  Facts,
  Loaded,
  Picture,
  Screen,
  Section,
  SiteButton,
  Txt,
  useSource,
} from '../../../src/ui';

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { queries } = useServer();
  const card = useQuery(queries.card(id));
  const profile = useQuery(queries.profile(id));
  return (
    <Screen onRefresh={() => Promise.all([card.refetch(), profile.refetch()])}>
      <BackButton to="/people" />
      <Loaded query={card}>
        {(data) => (
          <>
            <Head card={data} />
            <Loaded query={profile}>{(page) => <About card={data} profile={page} />}</Loaded>
          </>
        )}
      </Loaded>
    </Screen>
  );
}

/** One of the site's named colours, one like #a1b2c3, or the one everybody gets by their id. */
const fill = (colors: Colors, card: MemberCard) => {
  if (!card.color) return colorOf(colors, card.userId);
  if (card.color.startsWith('#')) return card.color;
  const named: Record<string, string> = { ...colors, amber: colors.warn };
  return named[card.color] ?? colorOf(colors, card.userId);
};

/** The server's background they chose, their Discord banner or a picture of their own. */
const pictureOf = (server: string, card: MemberCard) =>
  card.scene
    ? `/api/v1/servers/${server}/backgrounds/${card.scene}/picture`
    : (card.banner ??
      (card.pictureAt &&
        `/api/v1/servers/${server}/members/${card.userId}/card/picture?v=${Math.floor(Date.parse(card.pictureAt) / 1000)}`));

function Head({ card }: { card: MemberCard }) {
  const t = useText();
  const colors = useColors();
  const { server, person } = useServer();
  const { name, avatarUrl } = person(card.userId);
  const source = useSource(pictureOf(server.id, card));
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <View style={{ height: source ? 120 : 64, backgroundColor: fill(colors, card) }}>
        {source && <Image source={source} style={{ flex: 1 }} contentFit="cover" accessible={false} />}
      </View>
      <View style={{ padding: 16, gap: 10 }}>
        <View
          style={{
            marginTop: -52,
            alignSelf: 'flex-start',
            borderWidth: 4,
            borderColor: colors.surface,
            borderRadius: 44,
          }}
        >
          <Picture id={card.userId} name={name} url={avatarUrl} size={76} />
        </View>
        <Txt size="title">{name}</Txt>
        {card.about && <Txt tone="muted">{card.about}</Txt>}
        <Badges card={card} roles={12} />
        {card.mine && (
          <SiteButton path="me" icon="pencil">
            {t('Prof_Edit')}
          </SiteButton>
        )}
      </View>
    </Card>
  );
}

function About({ card, profile }: { card: MemberCard; profile: MemberProfilePage }) {
  const t = useText();
  const { server, format } = useServer();
  const now = card.free || card.game || card.voice;
  const ranks = card.dota || card.cs2 || card.lol;
  const { birthday, rankings } = profile;
  return (
    <>
      {now && (
        <Section title={t('Prof_Now')}>
          <NowLines card={card} />
        </Section>
      )}
      {birthday && (
        <Section
          title={t(card.mine ? 'Bday_Mine' : 'Ppl_Birthdays')}
          aside={
            <Badge tone={birthday.inDays === 0 ? 'warn' : 'plain'}>
              {birthday.inDays === 0
                ? t('Bday_Today')
                : birthday.inDays === 1
                  ? t('Bday_Tomorrow')
                  : t.count('Bday_In', birthday.inDays)}
            </Badge>
          }
        >
          <Txt>{format.dayMonth(new Date(Date.UTC(2024, birthday.month - 1, birthday.day, 12)))}</Txt>
        </Section>
      )}
      {ranks && (
        <Section title={t('Prof_Ranks')}>
          <RankFacts card={card} />
        </Section>
      )}
      {rankings.length > 0 && (
        <Section title={t('Lb_Title')}>
          {rankings.map(({ kind, week, allTime }) => (
            <View key={kind} style={{ gap: 6 }}>
              <Txt bold>{t(`Prof_Board_${kind}`)}</Txt>
              <Facts
                facts={[
                  [t('Prof_Week'), week && `#${week.place} · ${scoreText(t, format, kind, week.score, week.matches)}`],
                  [
                    t('Act_Period_all'),
                    allTime && `#${allTime.place} · ${scoreText(t, format, kind, allTime.score, allTime.matches)}`,
                  ],
                ]}
              />
            </View>
          ))}
        </Section>
      )}
      {card.groups.length > 0 && (
        <Section title={t(card.mine ? 'Card_MyGroups' : 'Card_Together')}>
          {card.groups.map((group) => (
            <Pressable
              key={group.id}
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 48 }}
            >
              <Picture id={group.id} name={group.name} url={groupImage(server.id, group)} square />
              <Txt style={{ flex: 1 }}>{group.name}</Txt>
            </Pressable>
          ))}
        </Section>
      )}
      {!now && !birthday && !ranks && rankings.length === 0 && card.groups.length === 0 && (
        <Txt tone="muted">{t('Card_Quiet')}</Txt>
      )}
    </>
  );
}
