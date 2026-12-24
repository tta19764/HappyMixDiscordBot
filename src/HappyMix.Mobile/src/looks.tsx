import { createContext, type ReactNode, use, useId } from 'react';
import { type TextStyle, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { WornLooks } from '@/api/generated';
import { badges } from '@/looks/badges';
import { bars, flames, size as grid, ice, leaf, leaves, pixels, runes, star, stems, thorns } from '@/looks/shapes';
import { along, clear, mix } from './color';
import { type Colors, named, useColors } from './theme';

/*
 * What members rent or earn, drawn as on the site (looks.css) but standing still. A look that the app doesn't know yet
 * shows as nothing.
 */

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

function Drawing({ look }: { look: string }) {
  const colors = useColors();
  const { mint, sky, pink, coral, violet, warn: amber } = colors;
  const dark = mix(mint, '#0b2f22', 0.62);
  switch (look) {
    case 'frame-gold':
      return <Ring colors={gold} />;
    case 'frame-champion':
      return (
        <>
          <Ring colors={gold} />
          {[-56, -28, 0, 28, 56].map((turn) => (
            <Path
              key={turn}
              d={star}
              fill="#fff3c9"
              stroke="#6b480a"
              strokeWidth="1.3"
              strokeLinejoin="round"
              transform={`rotate(${turn} ${middle} ${middle}) translate(${middle} ${middle + 55}) scale(${turn === 0 ? 1.9 : 1.4})`}
            />
          ))}
        </>
      );
    case 'frame-sound':
      return bars.map((path, group) => (
        <Path key={path} d={path} stroke={group === 1 ? sky : mint} strokeWidth="2.8" strokeLinecap="round" />
      ));
    case 'frame-spectrum':
      return <Ring colors={[sky, violet, pink, coral, amber, mint, sky]} />;
    case 'frame-glow':
      return (
        <>
          <Circle cx={middle} cy={middle} r="56" strokeWidth="11" fill="none" stroke={clear(pink, 0.2)} />
          <Circle cx={middle} cy={middle} r="54" strokeWidth="7" fill="none" stroke={clear(violet, 0.4)} />
          <Circle cx={middle} cy={middle} r="51.6" strokeWidth="3.4" fill="none" stroke={violet} />
        </>
      );
    case 'frame-laurel':
      return (
        <>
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
        </>
      );
    case 'frame-pixel':
      return (
        <>
          <Path d={pixels[0]} fill={violet} />
          <Path d={pixels[1]} fill={sky} />
        </>
      );
    case 'frame-stitch':
      return (
        <>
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
        </>
      );
    case 'frame-fire': {
      const [inner, body, tip] = flames[0] as string[];
      return (
        <>
          <Path d={tip} fill="#d9361e" />
          <Path d={body} fill="#f5822a" />
          <Path d={inner} fill="#ffd257" />
        </>
      );
    }
    case 'frame-orbit':
      return (
        <>
          <Circle cx={middle} cy={middle} r="55" strokeWidth="1.5" fill="none" stroke={colors.borderStrong} />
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
        </>
      );
    case 'frame-ice':
      return (
        <>
          <Path d={ice[1]} fill={sky} />
          <Path d={ice[0]} fill={mix(sky, '#ffffff', 0.45)} />
        </>
      );
    case 'frame-thorns':
      return (
        <>
          <Path d={thorns} fill={amber} />
          <Path d={stems[0]} fill="none" strokeWidth="2.6" stroke={dark} />
          <Path d={stems[1]} fill="none" strokeWidth="2.6" stroke={mint} />
        </>
      );
    case 'frame-neon':
      return [
        { color: pink, r: 53, dashes: '133.2 33.3' },
        { color: sky, r: 58, dashes: '109.33 72.88' },
      ].map(({ color, r, dashes }) => (
        <Circle
          key={color}
          cx={middle}
          cy={middle}
          r={r}
          strokeWidth="2.6"
          fill="none"
          stroke={color}
          strokeDasharray={dashes}
          strokeLinecap="round"
        />
      ));
    case 'frame-runes':
      return (
        <>
          <Circle cx={middle} cy={middle} r="51.5" strokeWidth="1.4" fill="none" stroke={violet} />
          {runes.map((rune, index) => (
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
          ))}
        </>
      );
    default:
      return null;
  }
}

/** The picture is 100 wide on the frames' grid; flames reach far out of it. */
const room = 170;

/** A border around a round picture of this size. It lies over the element it is in, a little bigger. */
export function Frame({ look, size }: { look: string; size: number }) {
  const width = (size * room) / 100;
  const over = (width - size) / 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -over, left: -over }}>
      <Svg width={width} height={width} viewBox={`${middle - room / 2} ${middle - room / 2} ${room} ${room}`}>
        <Drawing look={look} />
      </Svg>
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

/** The background that someone's name is on, or only the name. */
export function Plate({ look, children }: { look: string | null | undefined; children: ReactNode }) {
  const colors = useColors();
  const plate = look ? plates[look] : undefined;
  if (!plate) return children;
  const [one, two] = plate.map((name) => pick(colors, name)) as [string, string];
  return (
    <View style={{ flexShrink: 1, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' }}>
      <Blend colors={[one, two, one].map((color) => mix(color, colors.surface, 0.2))} />
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: one }} />
      {children}
    </View>
  );
}

const spots = Array.from({ length: 16 }, (_, index) => ({
  id: `spot${index}`,
  left: `${((index * 0.618) % 1) * 100}%` as const,
  top: `${((index * 0.755) % 1) * 100}%` as const,
  scale: 0.6 + ((index * 7) % 5) / 5,
}));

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

/** What someone wears behind their profile. It fills the element it is in. */
export function Effect({ look }: { look: string }) {
  const colors = useColors();
  if (look === 'effect-waves')
    return (
      <View style={[cover, { top: '55%', opacity: 0.3 }]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 200 40" preserveAspectRatio="none">
          <Path d="M0 20C25 4 75 4 100 20S175 36 200 20V40H0Z" fill={clear(colors.sky, 0.5)} />
          <Path d="M0 28C25 40 75 40 100 28S175 14 200 28V40H0Z" fill={clear(colors.sky, 0.5)} />
        </Svg>
      </View>
    );
  if (look === 'effect-grid')
    return (
      <View style={[cover, { top: '50%', opacity: 0.4 }]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none">
          {[2, 6, 12, 21, 34].map((y) => (
            <Line key={y} x1="0" x2="100" y1={y} y2={y} stroke={colors.pink} strokeWidth={0.5} />
          ))}
          {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((x) => (
            <Line key={x} x1={50 + x * 9} x2={50 + x * 24} y1="0" y2="40" stroke={colors.violet} strokeWidth={0.5} />
          ))}
        </Svg>
      </View>
    );
  return (
    <View style={[cover, { overflow: 'hidden' }]} pointerEvents="none">
      {spots.map(({ id, left, top, scale }, index) => {
        const place: ViewStyle = { position: 'absolute', left, top };
        if (look !== 'effect-stars') return <View key={id} style={[place, spotStyle(look, colors, index, scale)]} />;
        return (
          <View key={id} style={[place, { opacity: 0.55 }]}>
            <Svg width={scale * 11} height={scale * 11} viewBox="0 0 100 100">
              <Path
                d="M50 0L59 41L100 50L59 59L50 100L41 59L0 50L41 41Z"
                fill={index % 3 === 2 ? colors.sky : colors.warn}
              />
            </Svg>
          </View>
        );
      })}
    </View>
  );
}
