import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { MemberCard, MemberCardPlace } from '@/api/generated';
import { type Backed, cardPicture, has } from '@/people/card';
import { clear } from '../color';
import { Blend, Effect, Moves, useWorn } from '../looks';
import { Badges, NowLines, RankFacts } from '../person';
import { useServer, useText } from '../server';
import { type Colors, colorOf, named, useColors } from '../theme';
import { Card, PersonName, Picture, Txt, useSource } from '../ui';

/** One of the site's named colours, one like #a1b2c3, or the one everybody gets by their id. */
export const colorValue = (colors: Colors, color: string | null | undefined, id: string) =>
  (color?.startsWith('#') ? color : color && named(colors, color)) || colorOf(colors, id);

/** A picture that covers its element, with the part of it that someone chose. */
export function Covering({ src, place }: { src: string; place?: MemberCardPlace | null }) {
  const source = useSource(src);
  const at = place && ([`${place.x * 100}%`, `${place.y * 100}%`] as const);
  return (
    <Image
      source={source}
      contentFit="cover"
      contentPosition={at ? { left: at[0], top: at[1] } : 'center'}
      accessible={false}
      style={[
        StyleSheet.absoluteFill,
        place && at && { transform: [{ scale: place.zoom }], transformOrigin: `${at[0]} ${at[1]}` },
      ]}
    />
  );
}

/** A card with someone's background on top or behind all of it, and what they wear there. */
export function BackedCard({
  card,
  plain,
  tall,
  children,
}: {
  card: Backed;
  /** The height of the top without a picture, and with one. */
  plain: number;
  tall: number;
  children: ReactNode;
}) {
  const colors = useColors();
  const { server } = useServer();
  const effect = useWorn(card.userId)?.effect;
  const picture = cardPicture(server.id, card);
  const top = picture ? tall : plain;
  const first = colorValue(colors, card.color, card.userId);
  const background = (
    <>
      {card.color2 ? (
        <Blend slant colors={[first, colorValue(colors, card.color2, card.userId)]} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: first }]} />
      )}
      {picture && <Covering {...picture} />}
    </>
  );
  return (
    <Moves>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {card.full && (
          <View style={StyleSheet.absoluteFill}>
            {background}
            <View style={{ flex: 1, marginTop: top, backgroundColor: clear(colors.surface, 0.86) }} />
          </View>
        )}
        {effect && <Effect look={effect} />}
        <View style={{ height: top, overflow: 'hidden' }}>{!card.full && background}</View>
        <View style={{ padding: 16, gap: 10 }}>{children}</View>
      </Card>
    </Moves>
  );
}

/** The top of someone's profile: their background, picture, name and what they wear. */
export function CardHead({ card, children }: { card: MemberCard; children?: ReactNode }) {
  const colors = useColors();
  const { person } = useServer();
  const { name, avatarUrl } = person(card.userId);
  return (
    <BackedCard card={card} plain={64} tall={120}>
      <View
        style={{
          marginTop: -52,
          alignSelf: 'flex-start',
          borderWidth: 4,
          borderColor: card.full ? 'transparent' : colors.surface,
          borderRadius: 44,
        }}
      >
        <Picture id={card.userId} name={name} url={avatarUrl} size={76} />
      </View>
      <PersonName id={card.userId} size="title" lines={2} />
      {card.about && <Txt tone={card.full ? 'text' : 'muted'}>{card.about}</Txt>}
      {children}
    </BackedCard>
  );
}

/** A mini profile as others see it. */
export function MiniCard({ card }: { card: MemberCard }) {
  const t = useText();
  return (
    <CardHead card={card}>
      <Badges card={card} />
      <NowLines card={card} />
      {has(card, 'stats') && <RankFacts card={card} />}
      {card.groups.length > 0 && (
        <Txt size="small" tone={card.full ? 'text' : 'muted'}>
          {`${t('Card_MyGroups')}: ${card.groups.map((group) => group.name).join(', ')}`}
        </Txt>
      )}
    </CardHead>
  );
}
