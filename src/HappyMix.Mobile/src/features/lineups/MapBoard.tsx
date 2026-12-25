import { Image } from 'expo-image';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';
import type { LineupMap, LineupPosition, MapZone, ShapePoint } from '@/api/generated';
import { layered, middle, type Named, placeNames, polygon, zones } from '@/features/lineups/shapes';
import { zoneLooks } from '@/features/names';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { IconButton, Txt, useSource } from '../../ui';

const part = (value: number) => Math.min(1, Math.max(0, value));
const steps = [1, 1.5, 2.25, 3.4];
const sizes = { held: { letter: 7.4, around: 26, height: 28 }, other: { letter: 6, around: 8, height: 15 } };

/** Something that always stands on its spot, such as a button. */
export interface Held extends Named {
  node: ReactNode;
}

/**
 * The map's picture with things drawn over it, to zoom and to move; points are parts of its width and height. Names of
 * spots show where they fit.
 */
export function MapBoard({
  map,
  children,
  over,
  held = [],
  named = [],
  chosen,
  faded,
  onPress,
  onDraw,
}: {
  map: LineupMap;
  /** Shapes, in a box of 100 by 100. */
  children?: ReactNode;
  /** Placed in percent. */
  over?: ReactNode;
  held?: Held[];
  named?: LineupPosition[];
  /** Its name always shows, and the map moves to it. */
  chosen?: string | undefined;
  faded?: boolean;
  onPress?: (point: ShapePoint) => void;
  /** Where a finger went down and up. Neither the map nor the page scrolls while this is set. */
  onDraw?: ((from: ShapePoint, to: ShapePoint) => void) | undefined;
}) {
  const t = useText();
  const colors = useColors();
  const source = useSource(map.imageUrl);
  const across = useRef<ComponentRef<typeof ScrollView>>(null);
  const down = useRef<ComponentRef<typeof ScrollView>>(null);
  const [ratio, setRatio] = useState<number>();
  const [width, setWidth] = useState(0);
  const [step, setStep] = useState(0);
  const zoom = steps[step] ?? 1;
  const height = width / (ratio ?? 1);
  const size = { width: width * zoom, height: height * zoom };
  const box = useRef(size);
  box.current = size;
  const draw = useRef(onDraw);
  draw.current = onDraw;
  const pressed = useRef({ x: 0, y: 0 });
  /** How far the map is moved. */
  const at = useRef({ x: 0, y: 0 });
  const show = (x: number, y: number) => {
    const to = {
      x: Math.min(Math.max(0, x - width / 2), size.width - width),
      y: Math.min(Math.max(0, y - height / 2), size.height - height),
    };
    across.current?.scrollTo({ x: to.x, animated: false });
    down.current?.scrollTo({ y: to.y, animated: false });
    at.current = to;
  };
  // The middle of what is seen stays in the middle.
  const before = useRef(zoom);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only zooming moves it.
  useEffect(() => {
    if (before.current === zoom) return;
    const grown = zoom / before.current;
    before.current = zoom;
    const middle = { x: (at.current.x + width / 2) * grown, y: (at.current.y + height / 2) * grown };
    const timer = setTimeout(() => show(middle.x, middle.y), 0);
    return () => clearTimeout(timer);
  }, [zoom]);
  // A spot chosen in a list may be outside of what is seen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another spot moves the map.
  useEffect(() => {
    const shape = map.positions.find(({ name }) => name === chosen)?.shape ?? [];
    if (zoom === 1 || shape.length === 0) return;
    const { x, y } = middle(shape);
    const [left, top] = [x * size.width - at.current.x, y * size.height - at.current.y];
    if (left < 20 || left > width - 20 || top < 20 || top > height - 20) show(x * size.width, y * size.height);
  }, [chosen]);
  const drawing = useMemo(() => {
    let from: ShapePoint = { x: 0, y: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { locationX, locationY } }) => {
        from = { x: part(locationX / box.current.width), y: part(locationY / box.current.height) };
      },
      onPanResponderRelease: (_, { dx, dy }) =>
        draw.current?.(from, {
          x: part(from.x + dx / box.current.width),
          y: part(from.y + dy / box.current.height),
        }),
    });
  }, []);
  const names = width > 0 && ratio ? placeNames<Named & { node?: ReactNode }>(held, named, size, sizes, chosen) : [];
  const inside = (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
        <Image
          source={source}
          accessibilityLabel={map.name}
          contentFit="fill"
          onLoad={({ source: loaded }) => loaded.width && loaded.height && setRatio(loaded.width / loaded.height)}
          style={{ width: '100%', height: '100%' }}
        />
        <Svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          style={{ position: 'absolute', left: 0, top: 0 }}
        >
          {children}
        </Svg>
      </View>
      {names.map(({ name, label, x, y, node }) => (
        <At key={name} point={{ x, y }} touchable={!!node}>
          {node ?? (
            <View
              style={{
                borderRadius: 3,
                paddingHorizontal: 4,
                backgroundColor: name === chosen ? '#000000' : 'rgba(0,0,0,0.65)',
                opacity: faded ? 0.5 : 1,
              }}
            >
              <Txt lines={1} style={{ fontSize: 10, lineHeight: 14, color: '#ffffff' }}>
                {label}
              </Txt>
            </View>
          )}
        </At>
      ))}
      {over}
    </>
  );
  const seen = zones.filter((zone) => map.positions.some((spot) => spot.zone === zone && spot.shape.length > 0));
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2 }}>
          {seen.map((zone) => (
            <View key={zone} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <ZoneDot zone={zone} />
              <Txt size="caption" tone="muted">
                {t(zoneLooks[zone][0])}
              </Txt>
            </View>
          ))}
        </View>
        <View style={{ opacity: step === 0 ? 0.35 : 1 }}>
          <IconButton icon="minus" label={t('Ph_ZoomOut')} onPress={() => setStep(Math.max(0, step - 1))} />
        </View>
        <View style={{ opacity: step === steps.length - 1 ? 0.35 : 1 }}>
          <IconButton
            icon="plus"
            label={t('Ph_ZoomIn')}
            onPress={() => setStep(Math.min(steps.length - 1, step + 1))}
          />
        </View>
      </View>
      <View
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width - 2)}
        style={{
          minHeight: 120,
          overflow: 'hidden',
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          backgroundColor: colors.bg,
        }}
      >
        {width > 0 && (
          <ScrollView
            ref={down}
            nestedScrollEnabled
            scrollEnabled={step > 0 && !onDraw}
            scrollEventThrottle={100}
            onScroll={({ nativeEvent }) => {
              at.current.y = nativeEvent.contentOffset.y;
            }}
            style={{ height }}
          >
            <ScrollView
              ref={across}
              horizontal
              nestedScrollEnabled
              scrollEnabled={step > 0 && !onDraw}
              scrollEventThrottle={100}
              onScroll={({ nativeEvent }) => {
                at.current.x = nativeEvent.contentOffset.x;
              }}
            >
              {onDraw ? (
                <View {...drawing.panHandlers} style={size}>
                  {inside}
                </View>
              ) : (
                <Pressable
                  disabled={!onPress}
                  onPressIn={({ nativeEvent: { pageX, pageY } }) => {
                    pressed.current = { x: pageX, y: pageY };
                  }}
                  onPress={({ nativeEvent: { locationX, locationY, pageX, pageY } }) => {
                    // A finger that moved wanted to scroll.
                    if (Math.hypot(pageX - pressed.current.x, pageY - pressed.current.y) < 12)
                      onPress?.({ x: part(locationX / size.width), y: part(locationY / size.height) });
                  }}
                  style={size}
                >
                  {inside}
                </Pressable>
              )}
            </ScrollView>
          </ScrollView>
        )}
      </View>
    </View>
  );
}

/** The part of the map by color; its name always stands beside it. */
export const ZoneDot = ({ zone }: { zone: MapZone }) => (
  <View
    style={{
      width: 10,
      height: 10,
      borderRadius: 2,
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.4)',
      backgroundColor: zoneLooks[zone][1],
    }}
  />
);

const looks = {
  /** How much of the color fills it, and how thick its line is. */
  plain: [0.16, 1.25],
  busy: [0.42, 2],
  faint: [0.05, 1],
  chosen: [0.3, 3],
  from: [0.12, 2],
} as const;

/** The colors stay the same in every theme, because the pictures do. */
export function MapShape({
  points,
  look,
  zone = null,
}: {
  points: ShapePoint[];
  look: keyof typeof looks;
  zone?: MapZone | null;
}) {
  if (points.length === 0) return null;
  const color = zone && look !== 'chosen' && look !== 'from' ? zoneLooks[zone][1] : '#ffffff';
  const [fill, line] = looks[look];
  return (
    <Polygon
      points={polygon(points)}
      fill={color}
      fillOpacity={fill}
      stroke={color}
      strokeOpacity={look === 'faint' ? 0.5 : 1}
      strokeWidth={line}
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** Every spot in the color of its part of the map. */
export const AllShapes = ({
  positions,
  look,
}: {
  positions: LineupPosition[];
  look: (position: LineupPosition) => keyof typeof looks;
}) =>
  layered(positions).map((position) => (
    <MapShape key={position.name} points={position.shape} zone={position.zone} look={look(position)} />
  ));

/** From where it is thrown to where it lands. */
export function Throw({ from, to }: { from: ShapePoint[]; to: ShapePoint[] }) {
  if (from.length === 0 || to.length === 0) return null;
  const [start, end] = [middle(from), middle(to)];
  return (
    <Path
      d={`M${start.x * 100} ${start.y * 100}Q${(start.x + end.x) * 50} ${(start.y + end.y) * 50 - 12} ${end.x * 100} ${end.y * 100}`}
      fill="none"
      stroke="#ffffff"
      strokeWidth={3}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** Centered on a point of the map. */
export const At = ({ point, touchable, children }: { point: ShapePoint; touchable?: boolean; children: ReactNode }) => (
  <View
    pointerEvents={touchable ? 'box-none' : 'none'}
    style={{
      position: 'absolute',
      left: `${point.x * 100}%`,
      top: `${point.y * 100}%`,
      transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
    }}
  >
    {children}
  </View>
);
