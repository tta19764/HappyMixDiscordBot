import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { type ComponentRef, createContext, type ReactNode, use, useEffect, useId, useRef, useState } from 'react';
import { processColor, type TextStyle, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { type CSSAnimationProperties, steps, useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { WornLooks } from '@/api/generated';
import { badges } from '@/looks/badges';
import { depths, effects, rays, type Thing, type Tint } from '@/looks/effects';
import { frames, type How, type Layer, room, type Turn } from '@/looks/frames';
import { along, clear, mix } from './color';
import { lookPictures } from './lookPictures';
import { shineAt, slideAt } from './moving';
import { type Colors, named, useColors, useTheme } from './theme';

/*
 * What members rent or earn, drawn as on the site and moving at its pace (looks.css). A look that the app doesn't know
 * yet shows as nothing.
 */

/** Null outside of what is watched. */
const Moving = createContext<boolean | null>(null);

const looking = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

/** Nothing tells when a view scrolls out of the screen, so one timer for all of them asks where they are. */
function watch(look: () => void) {
  looking.add(look);
  timer ??= setInterval(() => {
    for (const one of looking) one();
  }, 400);
  look();
  return () => {
    looking.delete(look);
    if (looking.size > 0) return;
    clearInterval(timer);
    timer = undefined;
  };
}

/** Looks move only in here, while they can be seen and the phone doesn't ask for less motion. */
export function Moves({ style, children }: { style?: ViewStyle; children: ReactNode }) {
  // Inside of something that is watched already, that decides.
  if (use(Moving) !== null) return style ? <View style={style}>{children}</View> : children;
  return <Watched style={style}>{children}</Watched>;
}

function Watched({ style, children }: { style?: ViewStyle; children: ReactNode }) {
  const front = useIsFocused();
  const still = useReducedMotion();
  const on = front && !still;
  const place = useRef<ComponentRef<typeof View>>(null);
  const [seen, setSeen] = useState(false);
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (!on) return;
    return watch(() =>
      place.current?.measureInWindow((_, top, __, tall) => setSeen(tall > 0 && top < height && top + tall > 0)),
    );
  }, [on, height]);
  return (
    <View ref={place} collapsable={false} style={style}>
      <Moving value={on && seen}>{children}</Moving>
    </View>
  );
}

type Motion = CSSAnimationProperties;

function Move({ by, style, children }: { by?: Motion; style: ViewStyle; children?: ReactNode }) {
  const moving = use(Moving);
  if (!by || !moving) return <View style={style}>{children}</View>;
  return <Animated.View style={[style, { animationIterationCount: 'infinite', ...by }]}>{children}</Animated.View>;
}

const spin = (seconds: number, back = false): Motion => ({
  animationName: { from: { transform: [{ rotate: '0deg' }] }, to: { transform: [{ rotate: '360deg' }] } },
  animationDuration: `${seconds}s`,
  animationTimingFunction: 'linear',
  animationDirection: back ? 'reverse' : 'normal',
});
/** There and back again. */
const sway = (animationName: Motion['animationName'], seconds: number, delay = 0): Motion => ({
  animationName,
  animationDuration: `${seconds}s`,
  animationDelay: `${delay}s`,
  animationTimingFunction: 'ease-in-out',
  animationDirection: 'alternate',
});

/** What someone wears. Trying a look on only changes the answer around a preview. */
export const Worn = createContext<(id: string) => WornLooks | null>(() => null);
export const useWorn = (id: string) => use(Worn)(id);

const cover: ViewStyle = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };

/** How opaque a color is: react-native-svg takes that only on its own and forgets it in a color. */
const opacityOf = (color: string) => ((Number(processColor(color)) >>> 24) & 255) / 255;

/** Colors that blend from the left to the right or from the top down, behind what is next to it. */
export function Blend({ colors, slant = false, down = false }: { colors: string[]; slant?: boolean; down?: boolean }) {
  const id = `blend${useId().replace(/\W/g, '')}`;
  return (
    <View style={cover} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2={down ? '0' : '1'} y2={slant || down ? '1' : '0'}>
            {colors.map((color, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the same color may come twice.
              <Stop key={index} offset={index / (colors.length - 1)} stopColor={color} stopOpacity={opacityOf(color)} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** One of the pictures; with a color only its shape counts. */
const Shown = ({ picture, tint }: { picture: string; tint?: string }) => (
  <Image
    source={lookPictures[picture]}
    tintColor={tint}
    contentFit="fill"
    accessible={false}
    style={{ width: '100%', height: '100%' }}
  />
);

/** A strip of pictures behind a window that shows one of them at a time. */
const Strip = ({ picture, count, seconds }: { picture: string; count: number; seconds: number }) => (
  <View style={{ flex: 1, overflow: 'hidden' }}>
    <Move
      by={{
        animationName: { from: { transform: [{ translateX: '0%' }] }, to: { transform: [{ translateX: '-100%' }] } },
        animationDuration: `${seconds}s`,
        animationTimingFunction: steps(count),
      }}
      style={{ width: `${count * 100}%`, height: '100%' }}
    >
      <Shown picture={picture} />
    </Move>
  </View>
);

function turnMotion({ how, seconds, late = 0, back }: Turn): Motion {
  switch (how) {
    case 'spin':
      return { ...spin(seconds, back), animationDelay: `${-late}s` };
    case 'swing': {
      const [from, to] = back ? ['2.2deg', '-2.2deg'] : ['-2.2deg', '2.2deg'];
      return sway({ from: { transform: [{ rotate: from }] }, to: { transform: [{ rotate: to }] } }, seconds, -late);
    }
    case 'wag':
    case 'hang': {
      const [from, to] = back ? ['6deg', '-6deg'] : ['-6deg', '6deg'];
      return sway({ from: { transform: [{ rotate: from }] }, to: { transform: [{ rotate: to }] } }, seconds, -late);
    }
    case 'breathe':
      return sway(breathing, seconds, -late);
    case 'twinkle': {
      const gone = { opacity: 0, transform: [{ scale: 0.3 }, { rotate: '-30deg' }] };
      return {
        animationName: {
          '0%': gone,
          '20%': { opacity: 1, transform: [{ scale: 1 }, { rotate: '10deg' }] },
          '45%': gone,
          '100%': gone,
        },
        animationDuration: `${seconds}s`,
        animationDelay: `${-late}s`,
        animationTimingFunction: 'ease-in-out',
      };
    }
    default:
      return {
        animationName: {
          '0%': { opacity: 1 },
          '61%': { opacity: 1 },
          '62.5%': { opacity: 0.35 },
          '64%': { opacity: 1 },
          '65.5%': { opacity: 0.2 },
          '67%': { opacity: 1 },
          '92%': { opacity: 1 },
          '95%': { opacity: 0.75 },
          '100%': { opacity: 1 },
        },
        animationDuration: `${seconds}s`,
        animationDelay: `${-late}s`,
        animationTimingFunction: 'linear',
      };
  }
}

const breathing = {
  from: { opacity: 0.45, transform: [{ scale: 0.97 }] },
  to: { opacity: 1, transform: [{ scale: 1.025 }] },
};

/** What it turns around, when that isn't its middle. */
const origins: Partial<Record<How, ViewStyle['transformOrigin']>> = {
  swing: ['50%', '84%', 0],
  wag: ['50%', '84%', 0],
  hang: ['50%', 0, 0],
};

function FrameLayer({ layer: { picture, moves = [], strip, flip, spot } }: { layer: Layer }) {
  let shown: ReactNode = strip ? (
    <Strip picture={picture} {...strip} />
  ) : (
    <View style={{ flex: 1, transform: [{ scaleX: flip ? -1 : 1 }] }}>
      <Shown picture={picture} />
    </View>
  );
  for (const move of [...moves].reverse())
    shown = (
      <Move by={turnMotion(move)} style={{ flex: 1, transformOrigin: origins[move.how] }}>
        {shown}
      </Move>
    );
  if (!spot) return <View style={cover}>{shown}</View>;
  const turn = (spot.turn * Math.PI) / 180;
  const at = (middle: number) => `${((room / 2 + middle - spot.size / 2) / room) * 100}%` as const;
  const size = `${(spot.size / room) * 100}%` as const;
  return (
    <View
      style={{
        position: 'absolute',
        left: at(Math.sin(turn) * spot.away),
        top: at(-Math.cos(turn) * spot.away),
        width: size,
        height: size,
      }}
    >
      {shown}
    </View>
  );
}

/** A border around a round picture of this size. It lies over the element it is in, a little bigger. */
export function Frame({ look, size }: { look: string; size: number }) {
  const width = (size * room) / 100;
  const over = (width - size) / 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -over, left: -over, width, height: width }}>
      <Moves style={{ flex: 1 }}>
        {frames[look]?.map((layer, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the layers of a frame never change places.
          <FrameLayer key={index} layer={layer} />
        ))}
      </Moves>
    </View>
  );
}

export function BadgeIcon({ look, size = 18 }: { look: string; size?: number }) {
  const colors = useColors();
  const id = `badge${useId().replace(/\W/g, '')}`;
  const badge = badges[look];
  if (!badge) return null;
  const color = named(colors, badge.color) ?? colors.text;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0.5" y2="1">
          <Stop offset={0} stopColor={color} stopOpacity={0.72} />
          <Stop offset={1} stopColor={color} stopOpacity={0.14} />
        </LinearGradient>
      </Defs>
      <Path d={badge.path} fill={`url(#${id})`} />
      {badge.lines && <Path d={badge.lines} fill="none" />}
    </Svg>
  );
}

type ColorName = 'sky' | 'mint' | 'amber' | 'coral' | 'pink' | 'violet' | 'text' | 'surface2';
const names: Record<string, ColorName[]> = {
  'name-sunset': ['coral', 'amber'],
  'name-ocean': ['sky', 'mint'],
  'name-orchid': ['violet', 'pink'],
  'name-meadow': ['mint', 'amber'],
  'name-legend': ['amber', 'coral', 'violet'],
  'name-candy': ['pink', 'amber'],
  'name-frost': ['sky', 'violet'],
  'name-spectrum': ['coral', 'amber', 'mint', 'sky', 'violet'],
  'name-shine': ['text', 'amber', 'text'],
  'name-aurora': ['mint', 'violet'],
  'name-rose': ['coral', 'pink'],
  'name-lava': ['coral', 'amber', 'pink'],
  'name-neon': ['pink', 'violet', 'sky'],
};
const plates: Record<string, [ColorName, ColorName]> = {
  'plate-aurora': ['mint', 'violet'],
  'plate-ember': ['coral', 'amber'],
  'plate-tide': ['sky', 'mint'],
  'plate-gold': ['amber', 'surface2'],
  'plate-night': ['violet', 'sky'],
  'plate-neon': ['pink', 'violet'],
  'plate-sakura': ['pink', 'coral'],
  'plate-forest': ['mint', 'amber'],
  'plate-storm': ['sky', 'pink'],
  'plate-lava': ['coral', 'amber'],
  'plate-frost': ['sky', 'surface2'],
  'plate-galaxy': ['violet', 'pink'],
  'plate-circuit': ['mint', 'sky'],
  'plate-clouds': ['sky', 'violet'],
  'plate-hearts': ['pink', 'coral'],
};
/** Fonts that phones already have. */
export const fonts: Record<string, TextStyle> = {
  'font-mono': { fontFamily: 'monospace' },
  'font-serif': { fontFamily: 'serif' },
  'font-hand': { fontFamily: 'cursive' },
  'font-caps': { fontVariant: ['small-caps'], letterSpacing: 0.6 },
  'font-slant': { fontStyle: 'italic' },
  'font-wide': { letterSpacing: 2 },
};
const pick = (colors: Colors, name: ColorName) => named(colors, name) as string;

/** The colors of a name, mixed with the text color so that it stays easy to read; less of them on a plate. */
export const nameColors = (colors: Colors, look: string | null | undefined, onPlate: boolean) =>
  look ? names[look]?.map((name) => mix(pick(colors, name), colors.text, onPlate ? 0.4 : 0.7)) : undefined;

/** The moment from 0 to 1 of a round this long, ten times a second. */
function useRound(seconds: number) {
  const [moment, setMoment] = useState(0);
  useEffect(() => {
    if (!seconds) return setMoment(0);
    const from = Date.now();
    const timer = setInterval(() => setMoment((((Date.now() - from) / 1000) % seconds) / seconds), 100);
    return () => clearInterval(timer);
  }, [seconds]);
  return moment;
}

/** The names that move, and how long a round of each one is, in seconds. */
const rounds: Record<string, number> = {
  'name-shine': 5,
  'name-spectrum': 8,
  'name-legend': 6,
  'name-lava': 8,
  'name-neon': 8,
};

/** Whether something about a name moves, so that it has to be watched. */
export const nameMoves = (worn: WornLooks | null) => !!worn?.plate || !!(worn?.name && worn.name in rounds);

/** The color of a letter by its place in the name, from 0 to 1. */
export function useNameColor(look: string | null | undefined, onPlate: boolean) {
  const colors = useColors();
  const moving = use(Moving);
  const seconds = (moving && look && rounds[look]) || 0;
  const moment = useRound(seconds);
  const blend = nameColors(colors, look, onPlate);
  if (!blend) return undefined;
  if (!seconds) return (place: number) => along(blend, place);
  // A light over its own colors.
  if (look === 'name-legend') return (place: number) => shineAt([along(blend, place), colors.text], place, moment);
  const at = look === 'name-shine' ? shineAt : slideAt;
  return (place: number) => at(blend, place, moment);
}

/** The background that someone's name is on, or only the name. */
export function Plate({ look, children }: { look: string | null | undefined; children: ReactNode }) {
  const colors = useColors();
  const plate = look ? plates[look] : undefined;
  if (!plate) return children;
  const [one, two] = plate.map((name) => pick(colors, name)) as [string, string];
  return (
    <View style={{ flexShrink: 1, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' }}>
      {/* Three times as wide, so half of it is one and a half turns of the pattern: then it looks as at the start. */}
      <Move
        by={{
          animationName: { from: { transform: [{ translateX: '0%' }] }, to: { transform: [{ translateX: '-50%' }] } },
          animationDuration: '9s',
          animationTimingFunction: 'linear',
        }}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '300%' }}
      >
        <Blend colors={[one, two, one, two, one].map((color) => mix(color, colors.surface, 0.2))} />
      </Move>
      {/* 12 letters wide; four of them are wider than a phone. */}
      <Move
        by={{
          animationName: { from: { transform: [{ translateX: '0%' }] }, to: { transform: [{ translateX: '-25%' }] } },
          animationDuration: '18s',
          animationTimingFunction: 'linear',
        }}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: 768,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        {[0, 1, 2, 3].map((tile) => (
          <View key={tile} style={{ width: 192, height: 29 }}>
            <Shown picture={look as string} />
          </View>
        ))}
      </Move>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: one }} />
      {children}
    </View>
  );
}

const share = (value: number) => `${value}%` as const;
const down = (percent: number): ViewStyle => ({ transform: [{ translateY: share(percent) }] });

/** How a thing goes through the card. It is in a column as tall as the card, so its way is counted from the card. */
function wayMotion({ way, seconds, late, top, back, drift = 0 }: Thing): Motion | undefined {
  const own = { animationDuration: `${seconds}s`, animationDelay: `${-late}s` } as const;
  const aside = (part: number, up: number): ViewStyle => ({
    transform: [{ translateX: drift * part }, { translateY: share(top - up) }],
  });
  switch (way) {
    case 'fall':
      return {
        ...own,
        animationName: { from: down(0), to: down(100) },
        animationTimingFunction: 'linear',
      };
    case 'rise':
      return {
        ...own,
        animationName: { from: down(100), '70%': { ...down(30), opacity: 0.7 }, to: { ...down(0), opacity: 0 } },
        animationTimingFunction: 'linear',
      };
    case 'cross':
      // Its row starts before the card and ends behind it.
      return {
        ...own,
        animationName: { from: { transform: [{ translateX: '0%' }] }, to: { transform: [{ translateX: '100%' }] } },
        animationTimingFunction: 'linear',
        animationDirection: back ? 'reverse' : 'normal',
      };
    case 'wander':
      return {
        ...own,
        animationName: {
          '0%': aside(0, 0),
          '30%': aside(1, 7),
          '55%': aside(0.4, 13),
          '80%': aside(-0.6, 5),
          '100%': aside(0, 0),
        },
        animationTimingFunction: 'ease-in-out',
      };
    default:
      return undefined;
  }
}

/** What a thing does on its way. */
function ownMotion({ own, ownSeconds = 1, late, drift = 0, turn = 0 }: Thing): Motion | undefined {
  const time = { animationDuration: `${ownSeconds}s`, animationDelay: `${-late}s` } as const;
  const tumbled = (x: number, more: number, over: number): ViewStyle => ({
    transform: [
      { perspective: 120 },
      { translateX: x },
      { rotate: `${turn + more}deg` },
      { rotateX: `${over}deg` },
      { rotateY: `${over / 2}deg` },
    ],
  });
  const shot = (x: number, opacity: number): ViewStyle => ({
    opacity,
    transform: [{ rotate: `${turn}deg` }, { translateX: x }],
  });
  switch (own) {
    case 'sway':
      return sway(
        {
          from: { transform: [{ translateX: -drift }, { rotate: `${-turn}deg` }] },
          to: { transform: [{ translateX: drift }, { rotate: `${turn}deg` }] },
        },
        ownSeconds,
        -late,
      );
    case 'tumble':
      // Half a turn to the side is a whole one over, so it ends as it started.
      return {
        ...time,
        animationName: {
          '0%': tumbled(-drift, 0, 0),
          '50%': tumbled(drift, 110, 360),
          '100%': tumbled(-drift, 0, 720),
        },
        animationTimingFunction: 'ease-in-out',
      };
    case 'twinkle':
      return sway(
        { from: { opacity: 0.12, transform: [{ scale: 0.65 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } },
        ownSeconds,
        -late,
      );
    case 'blink':
      return {
        ...time,
        animationName: {
          '0%': { opacity: 0.08 },
          '35%': { opacity: 1 },
          '50%': { opacity: 1 },
          '100%': { opacity: 0.08 },
        },
        animationTimingFunction: 'ease-in-out',
      };
    case 'shoot':
      return {
        ...time,
        animationName: {
          '0%': shot(0, 0),
          '86%': shot(0, 0),
          '89%': shot(drift / 3, 1),
          '95%': shot(drift, 0),
          '100%': shot(drift, 0),
        },
        animationTimingFunction: 'linear',
      };
    case 'splash':
      return {
        ...time,
        animationName: {
          '0%': { opacity: 1, transform: [{ scale: 0.15 }] },
          '70%': { opacity: 0, transform: [{ scale: 1 }] },
          '100%': { opacity: 0, transform: [{ scale: 1 }] },
        },
        animationTimingFunction: 'ease-out',
      };
    case 'breathe':
      return sway(breathing, ownSeconds, -late);
    case 'spin':
      return { ...spin(ownSeconds), animationDelay: `${-late}s` };
    case 'echo':
      return {
        ...time,
        animationName: { '0%': { opacity: 1 }, '75%': { opacity: 0 }, '100%': { opacity: 0 } },
        animationTimingFunction: 'ease-out',
      };
    default:
      return undefined;
  }
}

function OneThing({ thing, tint }: { thing: Thing; tint?: string }) {
  const { picture, left, top, size, tall = 1, shown, way, own, back, turn = 0, strip, middle } = thing;
  const across = way === 'cross';
  const falls = way === 'fall';
  const leans = falls && !own;
  return (
    <View
      style={{
        position: 'absolute',
        // What falls starts above the card and ends below it.
        top: falls ? size * tall * -1.6 : 0,
        bottom: falls ? size * tall * -0.4 : 0,
        left: across ? size * -1.3 : share(left),
        right: across ? size * -0.3 : undefined,
        width: across ? undefined : size,
        opacity: shown,
        transform: leans ? [{ rotate: `${turn}deg` }] : undefined,
      }}
    >
      <Move
        by={wayMotion(thing)}
        style={across ? { flex: 1, transform: [{ translateX: share(left) }] } : { flex: 1, ...down(top) }}
      >
        <Move
          by={ownMotion(thing)}
          style={{
            position: 'absolute',
            top: across ? share(top) : 0,
            width: size,
            height: size * tall,
            marginLeft: middle && middle[0] - size / 2,
            marginTop: middle && middle[1] - (size * tall) / 2,
            opacity: own === 'shoot' ? 0 : 1,
            transform: leans ? undefined : [{ rotate: `${turn}deg` }],
          }}
        >
          <View style={{ flex: 1, transform: [{ scaleX: back ? -1 : 1 }] }}>
            {strip ? <Strip picture={picture} {...strip} /> : <Shown picture={picture} tint={tint} />}
          </View>
        </Move>
      </Move>
    </View>
  );
}

/** Lines that come closer: each goes to where the next one was. */
function Floor({ colors, bright }: { colors: Colors; bright: boolean }) {
  const top = bright ? 55 : 74;
  return (
    <>
      <View
        style={{
          position: 'absolute',
          left: '19%',
          width: '62%',
          aspectRatio: 300 / 170,
          bottom: share(100 - top),
          opacity: bright ? 0.7 : 0.34,
        }}
      >
        <Shown picture="sun" />
      </View>
      <View style={[cover, { top: share(top), opacity: bright ? 0.75 : 0.45, overflow: 'hidden' }]}>
        <Blend colors={[clear(colors.violet, 0.16), clear(colors.pink, 0.24), clear(colors.violet, 0.16)]} />
        <View style={cover}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            {rays.map((x) => (
              <Line key={x} x1={50} x2={x} y1={0} y2={100} stroke={colors.violet} strokeWidth={0.45} />
            ))}
          </Svg>
        </View>
        {depths.slice(1).map((next, index) => {
          const depth = depths[index] as number;
          return (
            <Move
              key={next}
              by={{
                animationName: { from: down(depth), to: down(next) },
                animationDuration: '1.5s',
                animationTimingFunction: 'linear',
              }}
              style={{ ...cover, ...down(depth) }}
            >
              <View style={{ height: 1.5, backgroundColor: colors.pink }} />
            </Move>
          );
        })}
      </View>
    </>
  );
}

/** What someone wears behind their profile. It fills the element it is in; behind text it is calmer than in the shop. */
export function Effect({ look, bright = false }: { look: string; bright?: boolean }) {
  const colors = useColors();
  const { dark } = useTheme();
  const scene = effects[look];
  if (!scene) return null;
  const tints: Record<Tint, string> = {
    snow: dark ? mix(colors.sky, colors.text, 0.28) : mix(colors.sky, '#ffffff', 0.72),
    sky: colors.sky,
    mint: colors.mint,
    amber: colors.warn,
    coral: colors.coral,
    pink: colors.pink,
    violet: colors.violet,
  };
  return (
    <View style={[cover, { overflow: 'hidden' }]} pointerEvents="none">
      {scene.ground && (
        <View style={cover}>
          <Image
            source={lookPictures[scene.ground.picture]}
            contentFit="cover"
            contentPosition={{ left: `${scene.ground.left}%`, top: `${scene.ground.top}%` }}
            accessible={false}
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      )}
      {scene.bands?.map(({ picture, tint, height, above = 0, shown, seconds, back }) => (
        <Move
          key={picture + height}
          by={{
            animationName: { from: { transform: [{ translateX: '0%' }] }, to: { transform: [{ translateX: '-50%' }] } },
            animationDuration: `${seconds}s`,
            animationTimingFunction: 'linear',
            animationDirection: back ? 'reverse' : 'normal',
          }}
          style={{
            position: 'absolute',
            bottom: share(above),
            left: 0,
            width: '200%',
            height: share(height),
            opacity: shown,
            flexDirection: 'row',
          }}
        >
          {[0, 1].map((half) => (
            <View key={half} style={{ width: '50%', height: '100%' }}>
              <Shown picture={picture} tint={tint && tints[tint]} />
            </View>
          ))}
        </Move>
      ))}
      {/* The shop shows ten small cards at once, and each thing that moves takes the phone's time. */}
      {(bright && !scene.ground ? scene.things.slice(0, 9) : scene.things).map((thing) => (
        <OneThing key={thing.id} thing={thing} tint={thing.tint && tints[thing.tint]} />
      ))}
      {scene.floor && <Floor colors={colors} bright={bright} />}
    </View>
  );
}
