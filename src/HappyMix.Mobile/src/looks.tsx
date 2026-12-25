import { useIsFocused } from 'expo-router';
import { type ComponentRef, createContext, type ReactNode, use, useEffect, useId, useRef, useState } from 'react';
import { type TextStyle, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { type CSSAnimationProperties, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { WornLooks } from '@/api/generated';
import { badges } from '@/looks/badges';
import { bars, flames, size as grid, ice, leaf, leaves, pixels, runes, star, stems, thorns } from '@/looks/shapes';
import { along, clear, mix } from './color';
import { shineAt, slideAt } from './moving';
import { type Colors, named, useColors } from './theme';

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

/** Colors that blend from the left to the right, behind what is next to it. */
export function Blend({ colors, slant = false }: { colors: string[]; slant?: boolean }) {
  const id = `blend${useId().replace(/\W/g, '')}`;
  return (
    <View style={cover} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2={slant ? '1' : '0'}>
            {colors.map((color, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the same color may come twice.
              <Stop key={index} offset={index / (colors.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const middle = grid / 2;
const at = (turn: number, away: number) =>
  `${(middle + Math.sin(turn) * away).toFixed(2)} ${(middle - Math.cos(turn) * away).toFixed(2)}`;
const pieces = 36;
const arcs = Array.from({ length: pieces }, (_, index) => {
  const turn = (index * Math.PI * 2) / pieces;
  // Each goes a little under the next one, so no lines show between them.
  return `M${at(turn, 54.1)}A54.1 54.1 0 0 1 ${at(turn + (Math.PI * 2) / pieces + 0.02, 54.1)}`;
});
const gold = ['#7d5710', '#f7dc8c', '#b98425', '#fff3c4', '#a87318', '#f3cf73', '#8a6015', '#ffe9a6', '#7d5710'];

const Ring = ({ colors }: { colors: string[] }) =>
  arcs.map((path, index) => (
    <Path key={path} d={path} strokeWidth="8.4" fill="none" stroke={along(colors, index / pieces)} />
  ));

/** One part of a frame, which moves around the middle. */
const Layer = ({ by, children }: { by?: Motion; children: ReactNode }) => (
  <Move by={by} style={cover}>
    <Svg
      width="100%"
      height="100%"
      viewBox={`${middle - room / 2} ${middle - room / 2} ${room} ${room}`}
      pointerEvents="none"
    >
      {children}
    </Svg>
  </Move>
);

const Stars = ({ turns, fill }: { turns: number[]; fill: string }) =>
  turns.map((turn) => (
    <Path
      key={turn}
      d={star}
      fill={fill}
      stroke="#6b480a"
      strokeWidth="1.3"
      strokeLinejoin="round"
      transform={`rotate(${turn} ${middle} ${middle}) translate(${middle} ${middle + 55}) scale(${turn === 0 ? 1.9 : 1.4})`}
    />
  ));
const starTurns = [-56, -28, 0, 28, 56];

/** The picture is 100 wide on the frames' grid; flames reach far out of it. */
const room = 170;

function Drawing({ look }: { look: string }) {
  const moving = use(Moving);
  const colors = useColors();
  const { mint, sky, pink, coral, violet, warn: amber } = colors;
  const dark = mix(mint, '#0b2f22', 0.62);
  switch (look) {
    case 'frame-gold':
      return (
        <Layer>
          <Ring colors={gold} />
        </Layer>
      );
    case 'frame-champion':
      return (
        <>
          <Layer by={spin(7)}>
            <Ring colors={gold} />
          </Layer>
          <Layer>
            <Stars turns={starTurns} fill="#fff3c9" />
          </Layer>
          {moving &&
            starTurns.map((turn, index) => (
              <Layer key={turn} by={sway({ from: { opacity: 0 }, to: { opacity: 1 } }, 1, index * -0.4)}>
                <Stars turns={[turn]} fill="#ffbe3d" />
              </Layer>
            ))}
        </>
      );
    case 'frame-sound':
      return bars.map((path, group) => (
        <Layer
          key={path}
          by={sway({ from: { transform: [{ scale: 1 }] }, to: { transform: [{ scale: 1.07 }] } }, 0.9, group * -0.3)}
        >
          <Path d={path} stroke={group === 1 ? sky : mint} strokeWidth="2.8" strokeLinecap="round" />
        </Layer>
      ));
    case 'frame-spectrum':
      return (
        <Layer by={spin(7)}>
          <Ring colors={[sky, violet, pink, coral, amber, mint, sky]} />
        </Layer>
      );
    case 'frame-glow':
      return (
        <>
          <Layer
            by={sway(
              {
                from: { opacity: 0.4, transform: [{ scale: 0.96 }] },
                to: { opacity: 1, transform: [{ scale: 1.03 }] },
              },
              1.8,
            )}
          >
            <Circle cx={middle} cy={middle} r="56" strokeWidth="11" fill="none" stroke={clear(pink, 0.2)} />
            <Circle cx={middle} cy={middle} r="54" strokeWidth="7" fill="none" stroke={clear(violet, 0.4)} />
          </Layer>
          <Layer>
            <Circle cx={middle} cy={middle} r="51.6" strokeWidth="3.4" fill="none" stroke={violet} />
          </Layer>
        </>
      );
    case 'frame-laurel':
      return (
        <Layer>
          {[1, -1].map((side) => (
            <G key={side} transform={`translate(${middle} ${middle}) scale(${side} 1)`}>
              {leaves.map(({ turn, inwards }) => (
                <Path
                  key={turn}
                  d={leaf}
                  fill={inwards ? dark : mint}
                  transform={`rotate(${turn}) translate(0 54) rotate(${inwards ? 196 : 158})`}
                />
              ))}
            </G>
          ))}
          <Circle cx={middle} cy={middle + 55} r="3.5" fill={amber} />
        </Layer>
      );
    case 'frame-pixel':
      return (
        <Layer>
          <Path d={pixels[0]} fill={violet} />
          <Path d={pixels[1]} fill={sky} />
        </Layer>
      );
    case 'frame-stitch':
      return (
        <Layer>
          <Circle
            cx={middle}
            cy={middle}
            r="54.5"
            strokeWidth="10"
            fill="none"
            stroke={mix(coral, colors.surface2, 0.38)}
          />
          <Circle
            cx={middle}
            cy={middle}
            r="54.5"
            strokeWidth="2.6"
            fill="none"
            stroke={coral}
            // 24 stitches around.
            strokeDasharray="8.56 5.707"
            strokeLinecap="round"
          />
        </Layer>
      );
    case 'frame-fire':
      return flames.slice(0, moving ? 3 : 1).map(([inner, body, tip], moment) => (
        <Layer
          key={inner}
          by={{
            animationName: {
              '0%': { opacity: 1 },
              '33.2%': { opacity: 1 },
              '33.3%': { opacity: 0 },
              '100%': { opacity: 0 },
            },
            animationDuration: '540ms',
            animationDelay: `${moment * 180 - 540}ms`,
            animationTimingFunction: 'linear',
          }}
        >
          <Path d={tip} fill="#d9361e" />
          <Path d={body} fill="#f5822a" />
          <Path d={inner} fill="#ffd257" />
        </Layer>
      ));
    case 'frame-orbit':
      return (
        <>
          <Layer>
            <Circle cx={middle} cy={middle} r="55" strokeWidth="1.5" fill="none" stroke={colors.borderStrong} />
          </Layer>
          <Layer by={spin(7)}>
            {[sky, pink].map((color, index) => (
              <G key={color} transform={`rotate(${index * 180} ${middle} ${middle})`}>
                <Path
                  d={`M${middle - 38.9} ${middle - 38.9}A55 55 0 0 1 ${middle} 7`}
                  stroke={clear(color, 0.45)}
                  strokeWidth="3"
                  fill="none"
                />
                <Circle cx={middle} cy="7" r="5" fill={color} />
              </G>
            ))}
          </Layer>
        </>
      );
    case 'frame-ice':
      return (
        <Layer>
          <Path d={ice[1]} fill={sky} />
          <Path d={ice[0]} fill={mix(sky, '#ffffff', 0.45)} />
        </Layer>
      );
    case 'frame-thorns':
      return (
        <Layer>
          <Path d={thorns} fill={amber} />
          <Path d={stems[0]} fill="none" strokeWidth="2.6" stroke={dark} />
          <Path d={stems[1]} fill="none" strokeWidth="2.6" stroke={mint} />
        </Layer>
      );
    case 'frame-neon':
      return [
        { color: pink, r: 53, dashes: '133.2 33.3' },
        { color: sky, r: 58, dashes: '109.33 72.88' },
      ].map(({ color, r, dashes }, index) => (
        <Layer key={color} by={index ? spin(11, true) : spin(7)}>
          <Circle
            cx={middle}
            cy={middle}
            r={r}
            strokeWidth="2.6"
            fill="none"
            stroke={color}
            strokeDasharray={dashes}
            strokeLinecap="round"
          />
        </Layer>
      ));
    case 'frame-runes':
      return (
        <>
          <Layer>
            <Circle cx={middle} cy={middle} r="51.5" strokeWidth="1.4" fill="none" stroke={violet} />
          </Layer>
          <Move by={spin(40)} style={cover}>
            {/* Every fourth sign fades together: 16 pictures of their own would be a lot to draw. */}
            {[0, 1, 2, 3].map((group) => (
              <Layer key={group} by={sway({ from: { opacity: 0.3 }, to: { opacity: 1 } }, 2.8, group * -1.4)}>
                {runes.map(
                  (rune, index) =>
                    index % 4 === group && (
                      <Path
                        key={rune}
                        d={rune}
                        fill="none"
                        stroke={violet}
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        transform={`rotate(${index * 22.5} ${middle} ${middle}) translate(${middle} 4) scale(.62)`}
                      />
                    ),
                )}
              </Layer>
            ))}
          </Move>
        </>
      );
    default:
      return null;
  }
}

/** A border around a round picture of this size. It lies over the element it is in, a little bigger. */
export function Frame({ look, size }: { look: string; size: number }) {
  const width = (size * room) / 100;
  const over = (width - size) / 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -over, left: -over, width, height: width }}>
      <Moves style={{ flex: 1 }}>
        <Drawing look={look} />
      </Moves>
    </View>
  );
}

export function BadgeIcon({ look, size = 18 }: { look: string; size?: number }) {
  const colors = useColors();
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
      <Path d={badge.path} fill={color} fillOpacity={0.28} />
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

/** Whether something about a name moves, so that it has to be watched. */
export const nameMoves = (worn: WornLooks | null) =>
  !!worn?.plate || worn?.name === 'name-shine' || worn?.name === 'name-spectrum';

/** The color of a letter by its place in the name, from 0 to 1. */
export function useNameColor(look: string | null | undefined, onPlate: boolean) {
  const colors = useColors();
  const moving = use(Moving);
  const seconds = moving ? (look === 'name-shine' ? 5 : look === 'name-spectrum' ? 8 : 0) : 0;
  const moment = useRound(seconds);
  const blend = nameColors(colors, look, onPlate);
  if (!blend) return undefined;
  if (!seconds) return (place: number) => along(blend, place);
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
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: one }} />
      {children}
    </View>
  );
}

const spots = Array.from({ length: 16 }, (_, index) => ({
  id: `spot${index}`,
  left: `${((index * 0.618) % 1) * 100}%` as const,
  top: ((index * 0.755) % 1) * 100,
  scale: 0.6 + ((index * 7) % 5) / 5,
}));

const moved = (x: number, y: number) => ({ transform: [{ translateX: x }, { translateY: `${y}%` as const }] });

/** How one of the things moves. It is in a column as tall as the card, so its way is counted from the card. */
function spotMotion(look: string, index: number, top: number): Motion {
  const own: Omit<Motion, 'animationName'> = {
    animationDuration: look === 'effect-rain' ? `${1.1 + (index % 5) / 6}s` : `${8 + ((index * 5) % 7)}s`,
    animationDelay: `${-((index * 3.7) % 14)}s`,
    animationTimingFunction: 'linear',
  };
  switch (look) {
    case 'effect-embers':
    case 'effect-bubbles':
      return {
        ...own,
        animationName: {
          '0%': { ...moved(0, 103), opacity: 0.75 },
          '60%': { ...moved(7.2, 47.2), opacity: 0.5 },
          '100%': { ...moved(12, 10), opacity: 0 },
        },
      };
    case 'effect-rain':
      return { ...own, animationName: { from: moved(0, -12), to: moved(0, 103) } };
    case 'effect-fireflies':
      return {
        ...own,
        animationTimingFunction: 'ease-in-out',
        animationName: {
          '0%': { ...moved(0, top), opacity: 0.1 },
          '25%': { ...moved(13, top - 4.5), opacity: 0.9 },
          '50%': { ...moved(26, top - 9), opacity: 0.2 },
          '75%': { ...moved(13, top - 4.5), opacity: 0.9 },
          '100%': { ...moved(0, top), opacity: 0.1 },
        },
      };
    case 'effect-stars':
      return {
        ...own,
        animationTimingFunction: 'ease-in-out',
        animationName: { '0%': { opacity: 1 }, '50%': { opacity: 0.18 }, '100%': { opacity: 1 } },
      };
    default:
      return { ...own, animationName: { '0%': moved(0, -3), '50%': moved(8, 50), '100%': moved(0, 103) } };
  }
}

/** One of the 16 things an effect is made of. */
function spotStyle(look: string, colors: Colors, index: number, scale: number): ViewStyle | undefined {
  const { sky, pink, mint, coral, warn: amber } = colors;
  const round = (width: number): ViewStyle => ({ width, height: width, borderRadius: width / 2 });
  switch (look) {
    case 'effect-snow':
      return { ...round(scale * 5), backgroundColor: clear(sky, 0.55) };
    case 'effect-embers':
      return {
        width: scale * 5,
        height: scale * 5,
        borderRadius: 1,
        opacity: 0.6,
        backgroundColor: index % 3 === 2 ? amber : coral,
      };
    case 'effect-coins':
      return {
        ...round(scale * 10),
        opacity: 0.7,
        borderWidth: 1.5,
        borderColor: amber,
        backgroundColor: clear(amber, 0.4),
      };
    case 'effect-rain':
      return {
        width: 1.5,
        height: scale * 26,
        backgroundColor: clear(sky, 0.45),
        transform: [{ rotate: '6deg' }],
      };
    case 'effect-bubbles':
      return {
        ...round(scale * 13),
        borderWidth: 1.5,
        borderColor: clear(sky, 0.55),
        backgroundColor: clear(sky, 0.12),
      };
    case 'effect-leaves':
      return {
        width: scale * 11,
        height: scale * 11,
        borderTopRightRadius: scale * 11,
        borderBottomLeftRadius: scale * 11,
        backgroundColor: clear([mint, amber, coral][index % 3] as string, 0.6),
      };
    case 'effect-fireflies':
      return { ...round(scale * 7), borderWidth: scale * 1.5, borderColor: clear(amber, 0.3), backgroundColor: amber };
    case 'effect-confetti':
      return {
        width: scale * 6,
        height: scale * 11,
        borderRadius: 1,
        backgroundColor: clear([mint, amber, pink, sky][index % 4] as string, 0.65),
        transform: [{ rotate: index % 4 === 0 ? '-40deg' : '25deg' }],
      };
    default:
      return undefined;
  }
}

const wave = 'M0 28C25 40 75 40 100 28S175 14 200 28 275 40 300 28 375 14 400 28V40H0Z';
/** Where the lines of the grid are, in percent from the horizon. */
const depths = [0, 5, 15, 30, 52, 85, 130];

/** What someone wears behind their profile. It fills the element it is in. */
export function Effect({ look }: { look: string }) {
  const colors = useColors();
  if (look === 'effect-waves')
    return (
      <View style={[cover, { top: '55%', opacity: 0.3, overflow: 'hidden' }]} pointerEvents="none">
        {['M0 20C25 4 75 4 100 20S175 36 200 20 275 4 300 20 375 36 400 20V40H0Z', wave].map((path, index) => (
          <Move
            key={path}
            by={{
              animationName: {
                from: { transform: [{ translateX: '0%' }] },
                to: { transform: [{ translateX: '-50%' }] },
              },
              animationDuration: '14s',
              animationTimingFunction: 'linear',
              animationDirection: index ? 'reverse' : 'normal',
            }}
            style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '200%' }}
          >
            <Svg width="100%" height="100%" viewBox="0 0 400 40" preserveAspectRatio="none">
              <Path d={path} fill={clear(colors.sky, 0.5)} />
            </Svg>
          </Move>
        ))}
      </View>
    );
  if (look === 'effect-grid')
    return (
      <View style={[cover, { top: '50%', opacity: 0.4, overflow: 'hidden' }]} pointerEvents="none">
        {/* Each line comes closer until it is where the next one was. */}
        {depths.slice(0, -1).map((depth, index) => (
          <Move
            key={depth}
            by={{
              animationName: { from: moved(0, depth), to: moved(0, depths[index + 1] as number) },
              animationDuration: '2.4s',
              animationTimingFunction: 'linear',
            }}
            style={{ ...cover, ...moved(0, depth) }}
          >
            <View style={{ height: 1.5, backgroundColor: colors.pink }} />
          </Move>
        ))}
        <Svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none">
          {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((x) => (
            <Line key={x} x1={50 + x * 9} x2={50 + x * 24} y1="0" y2="40" stroke={colors.violet} strokeWidth={0.5} />
          ))}
        </Svg>
      </View>
    );
  return (
    <View style={[cover, { overflow: 'hidden' }]} pointerEvents="none">
      {spots.map(({ id, left, top, scale }, index) => (
        <Move
          key={id}
          by={spotMotion(look, index, top)}
          style={{ position: 'absolute', top: 0, bottom: 0, left, ...moved(0, top) }}
        >
          {look === 'effect-stars' ? (
            <View style={{ opacity: 0.55 }}>
              <Svg width={scale * 11} height={scale * 11} viewBox="0 0 100 100">
                <Path
                  d="M50 0L59 41L100 50L59 59L50 100L41 59L0 50L41 41Z"
                  fill={index % 3 === 2 ? colors.sky : colors.warn}
                />
              </Svg>
            </View>
          ) : (
            <View style={spotStyle(look, colors, index, scale)} />
          )}
        </Move>
      ))}
    </View>
  );
}
