import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { MemberCard, MemberCardLayout, MemberCardPlace, MemberCardSpot } from '@/api/generated';
import type { Size } from '@/components/crop';
import { type Backed, type Background, cardPicture, has } from '@/people/card';
import { behindWords, centred, fade, layoutFor, type Shape } from '@/people/layout';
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

/** A picture around its chosen point, in all of the parent. */
function Around({ src, spot, blurred }: { src: string; spot: MemberCardSpot; blurred?: boolean }) {
  const source = useSource(src);
  const [picture, setPicture] = useState<Size>();
  const [frame, setFrame] = useState<Size>();
  return (
    <View
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      onLayout={({ nativeEvent: { layout } }) => setFrame({ width: layout.width, height: layout.height })}
    >
      <Image
        source={source}
        contentFit={picture ? 'fill' : 'cover'}
        contentPosition={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }}
        blurRadius={blurred ? 12 : 0}
        accessible={false}
        onLoad={({ source: { width, height } }) => setPicture({ width, height })}
        style={picture && frame ? { position: 'absolute', ...centred(picture, frame, spot) } : StyleSheet.absoluteFill}
      />
    </View>
  );
}

/** A color that gets stronger, or weaker, towards the bottom. */
function Shade({ color, from, to }: { color: string; from: number; to: number }) {
  const id = `shade${Math.round(from * 100)}to${Math.round(to * 100)}`;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none">
      <Defs>
        {/* Everything that shades the same way may share the name. */}
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={from} />
          <Stop offset="1" stopColor={color} stopOpacity={to} />
        </LinearGradient>
      </Defs>
      <Rect width="1" height="1" fill={`url(#${id})`} />
    </Svg>
  );
}

/** One picture drawn once or twice, so an ordinary GIF fills a card of any shape. A phone can't fade a picture, so a shade joins the two. */
export function Layers({ src, layout, low }: { src: string; layout: MemberCardLayout; low?: number }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const { rest, top, under } = layout;
  const height = low ?? (width * layout.height) / 100;
  const dark = layout.dark / 100;
  const end = height * (1 - fade);
  const across = { position: 'absolute', left: 0, right: 0, overflow: 'hidden' } as const;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={({ nativeEvent: { layout: box } }) => setWidth(box.width)}
    >
      {rest === 'whole' && <Around src={src} spot={top} />}
      {(rest === 'part' || rest === 'blur') && (
        <View style={{ ...across, top: height, bottom: 0 }}>
          <Around src={src} spot={rest === 'part' ? under : top} blurred={rest === 'blur'} />
        </View>
      )}
      {rest !== 'whole' && (
        <View style={{ ...across, top: 0, height }}>
          <Around src={src} spot={top} />
        </View>
      )}
      {rest !== 'none' && (
        <>
          <View style={{ ...across, top: height - end, height: end }}>
            <Shade color={colors.surface} from={0} to={rest === 'whole' ? dark : 1} />
          </View>
          {rest !== 'whole' && (
            <View style={{ ...across, top: height, height: end }}>
              <Shade color={colors.surface} from={1} to={dark} />
            </View>
          )}
          <View
            style={{
              ...across,
              top: rest === 'whole' ? height : height + end,
              bottom: 0,
              backgroundColor: clear(colors.surface, dark),
            }}
          />
        </>
      )}
    </View>
  );
}

export const topOf = (layout: MemberCardLayout) => ({ width: '100%', aspectRatio: 100 / layout.height }) as const;

/** What the top of a profile may be given besides the card. */
interface HeadProps {
  card: MemberCard;
  picture?: Background | null;
  over?: ReactNode;
}

/** A card with someone's background on top or behind all of it, and what they wear there. */
export function BackedCard({
  card,
  picture: unsaved,
  shape = 'mini',
  plain,
  tall,
  low,
  over,
  children,
}: {
  card: Backed;
  /** One that isn't saved yet, or null for none. */
  picture?: Background | null;
  shape?: Shape;
  /** The height of the top without a picture, and with one. */
  plain: number;
  tall: number;
  /** The top is always `tall`, whatever they chose. */
  low?: boolean;
  /** Lies over the whole card. */
  over?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  const { server } = useServer();
  const effect = useWorn(card.userId)?.effect;
  const picture = unsaved === undefined ? cardPicture(server.id, card) : unsaved;
  const layout = picture && layoutFor(card, shape);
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
        {layout && <Layers src={picture.src} layout={layout} low={low ? tall : undefined} />}
        {!layout && card.full && (
          <View style={StyleSheet.absoluteFill}>
            {background}
            <View style={{ flex: 1, marginTop: top, backgroundColor: clear(colors.surface, 0.86) }} />
          </View>
        )}
        {effect && <Effect look={effect} />}
        <View style={layout && !low ? topOf(layout) : { height: top, overflow: 'hidden' }}>
          {!layout && !card.full && background}
        </View>
        <View style={{ padding: 16, gap: 10 }}>{children}</View>
        {over}
      </Card>
    </Moves>
  );
}

/** The top of someone's profile: their background, picture, name and what they wear. */
export function CardHead({
  card,
  shape = 'mini',
  children,
  ...rest
}: HeadProps & { shape?: Shape; children?: ReactNode }) {
  const colors = useColors();
  const { person } = useServer();
  const { name, avatarUrl } = person(card.userId);
  const over = behindWords(card, shape);
  return (
    <BackedCard card={card} shape={shape} plain={64} tall={120} {...rest}>
      <View
        style={{
          marginTop: -52,
          alignSelf: 'flex-start',
          borderWidth: 4,
          borderColor: over ? 'transparent' : colors.surface,
          borderRadius: 44,
        }}
      >
        <Picture id={card.userId} name={name} url={avatarUrl} size={76} />
      </View>
      <PersonName id={card.userId} size="title" lines={2} />
      {card.about && <Txt tone={over ? 'text' : 'muted'}>{card.about}</Txt>}
      {children}
    </BackedCard>
  );
}

/** A mini profile as others see it. */
export function MiniCard({ card, ...rest }: HeadProps) {
  const t = useText();
  return (
    <CardHead card={card} {...rest}>
      <Badges card={card} />
      <NowLines card={card} />
      {has(card, 'stats') && <RankFacts card={card} />}
      {card.groups.length > 0 && (
        <Txt size="small" tone={behindWords(card, 'mini') ? 'text' : 'muted'}>
          {`${t('Card_MyGroups')}: ${card.groups.map((group) => group.name).join(', ')}`}
        </Txt>
      )}
    </CardHead>
  );
}
