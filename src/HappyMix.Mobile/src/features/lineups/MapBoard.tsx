import { Image } from 'expo-image';
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, PanResponder, Pressable, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import type { LineupMap, LineupPosition, MapZone, ShapePoint } from '@/api/generated';
import { layered, middle, type Named, placeNames, polygon, zones } from '@/features/lineups/shapes';
import {
  dragged,
  kept,
  most,
  placed,
  roughly,
  type View as Seen,
  seenFrom,
  showing,
  whole,
  zoomed,
} from '@/features/lineups/view';
import { zoneLooks } from '@/features/names';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { IconButton, Txt, useSource } from '../../ui';

const part = (value: number) => Math.min(1, Math.max(0, value));
const sizes = { held: { letter: 7.4, around: 26, height: 28 }, other: { letter: 6, around: 8, height: 15 } };
/** The map is drawn this much bigger than its frame, so it stays sharp when it comes closer. */
const drawn = 2;
/** Lines are drawn thicker, because all of the map is shown smaller than it is drawn. */
export const thicker = 1.6;
/** Milliseconds between two presses that are one double press. */
const quick = 320;

const Zoom = createContext<SharedValue<number> | null>(null);

/** Something that always stands on its spot, such as a button. */
export interface Held extends Named {
  node: ReactNode;
}

/**
 * The map's picture with things drawn over it; points are parts of its width and height. It zooms with two fingers, a
 * double press and buttons, and moves with one finger when it is bigger than its frame. Names of spots show where they
 * fit.
 */
export function MapBoard({
  map,
  children,
  over,
  held = [],
  named = [],
  chosen,
  focus,
  faded,
  above,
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
  /** Its name always shows. */
  chosen?: string | undefined;
  /** The map goes to these points, and back to all of it without them. */
  focus?: ShapePoint[] | undefined;
  faded?: boolean;
  /** Beside the zoom buttons; which color is which part of the map without it. */
  above?: ReactNode;
  onPress?: (point: ShapePoint) => void;
  /** Where a finger went down and up. One finger doesn't move the map or the page while this is set. */
  onDraw?: ((from: ShapePoint, to: ShapePoint) => void) | undefined;
}) {
  const t = useText();
  const colors = useColors();
  const source = useSource(map.imageUrl);
  const [ratio, setRatio] = useState<number>();
  const [width, setWidth] = useState(0);
  const height = width / (ratio ?? 1);
  /** The zoom names are placed for, and whether the map is bigger than its frame. */
  const [near, setNear] = useState(1);
  const [bigger, setBigger] = useState(false);
  const zoom = useSharedValue(1);
  const left = useSharedValue(0);
  const top = useSharedValue(0);
  const now = (): Seen => seenFrom(zoom.get(), left.get(), top.get());
  const go = (next: Seen) => {
    const view = kept(next);
    const place = placed(view);
    zoom.set(withTiming(view.zoom, { duration: 300 }));
    left.set(withTiming(place.left, { duration: 300 }));
    top.set(withTiming(place.top, { duration: 300 }));
  };
  useAnimatedReaction(
    () => [roughly(zoom.get()), zoom.get() > 1.001 ? 1 : 0] as const,
    (is, was) => {
      if (is[0] !== was?.[0]) scheduleOnRN(setNear, is[0]);
      if (is[1] !== was?.[1]) scheduleOnRN(setBigger, is[1] === 1);
    },
  );

  const wanted = polygon(focus ?? []);
  const went = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only other points move the map.
  useEffect(() => {
    if (focus && wanted) go(showing(now(), focus));
    else if (went.current) go(whole);
    went.current = !!wanted;
  }, [wanted]);

  const start = useSharedValue({ view: whole, x: 0, y: 0 });
  const pinching = useSharedValue(false);
  const put = (view: Seen) => {
    'worklet';
    const place = placed(view);
    zoom.set(view.zoom);
    left.set(place.left);
    top.set(place.top);
  };
  const pinch = usePinchGesture({
    onActivate: (event) => {
      'worklet';
      pinching.set(true);
      start.set({ view: seenFrom(zoom.get(), left.get(), top.get()), x: event.focalX, y: event.focalY });
    },
    onUpdate: (event) => {
      'worklet';
      const { view, x, y } = start.get();
      const closer = zoomed(view, view.zoom * event.scale, { x: x / width, y: y / height });
      put(dragged(closer, (event.focalX - x) / width, (event.focalY - y) / height));
    },
    onFinalize: () => {
      'worklet';
      pinching.set(false);
    },
  });
  const pan = usePanGesture({
    enabled: bigger && !onDraw,
    // Sooner than the page starts to scroll.
    minDistance: 4,
    averageTouches: true,
    onUpdate: (event) => {
      'worklet';
      if (pinching.get()) return;
      put(dragged(seenFrom(zoom.get(), left.get(), top.get()), event.changeX / width, event.changeY / height));
    },
  });
  const gesture = useSimultaneousGestures(pinch, pan);

  /** The point of the map under a point of the frame. */
  const under = (x: number, y: number): ShapePoint => {
    const view = now();
    return { x: part(view.x + (x / width - 0.5) / view.zoom), y: part(view.y + (y / height - 0.5) / view.zoom) };
  };
  const last = useRef<{ time: number; x: number; y: number; view: Seen; point: ShapePoint }>(undefined);
  const press = ({ nativeEvent: { locationX: x, locationY: y, timestamp: time } }: GestureResponderEvent) => {
    const before = last.current;
    if (before && time - before.time < quick && Math.hypot(x - before.x, y - before.y) < 30) {
      last.current = undefined;
      go({ zoom: Math.max(2, before.view.zoom * 2), ...before.point });
      return;
    }
    const point = under(x, y);
    last.current = { time, x, y, view: now(), point };
    onPress?.(point);
  };
  const draw = useRef({ onDraw, under });
  draw.current = { onDraw, under };
  const drawing = useMemo(() => {
    let from = { x: 0, y: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { locationX: x, locationY: y } }) => {
        from = { x, y };
      },
      onPanResponderRelease: (_, { dx, dy }) => {
        const { under } = draw.current;
        draw.current.onDraw?.(under(from.x, from.y), under(from.x + dx, from.y + dy));
      },
    });
  }, []);
  const names =
    width > 0 && ratio
      ? placeNames<Named & { node?: ReactNode }>(
          held,
          named,
          { width: width * near, height: height * near },
          sizes,
          chosen,
        )
      : [];
  const moving = useAnimatedStyle(() => ({
    transform: [{ translateX: left.get() * width }, { translateY: top.get() * height }, { scale: zoom.get() / drawn }],
  }));
  const window = useAnimatedStyle(() => ({
    left: `${(-left.get() / zoom.get()) * 100}%`,
    top: `${(-top.get() / zoom.get()) * 100}%`,
    width: `${100 / zoom.get()}%`,
    height: `${100 / zoom.get()}%`,
  }));
  const Surface = onDraw ? View : Pressable;
  const seen = zones.filter((zone) => map.positions.some((spot) => spot.zone === zone && spot.shape.length > 0));
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1 }}>
          {above ?? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2 }}>
              {seen.map((zone) => (
                <View key={zone} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <ZoneDot zone={zone} />
                  <Txt size="caption" tone="muted">
                    {t(zoneLooks[zone][0])}
                  </Txt>
                </View>
              ))}
            </View>
          )}
        </View>
        <View style={{ opacity: bigger ? 1 : 0.35 }}>
          <IconButton icon="minus" label={t('Ph_ZoomOut')} onPress={() => go(zoomed(now(), zoom.get() / 1.6))} />
        </View>
        <View style={{ opacity: near < most / 1.3 ? 1 : 0.35 }}>
          <IconButton icon="plus" label={t('Ph_ZoomIn')} onPress={() => go(zoomed(now(), zoom.get() * 1.6))} />
        </View>
        <View style={{ opacity: bigger ? 1 : 0.35 }}>
          <IconButton icon="whole" label={t('Ln_WholeMap')} onPress={() => go(whole)} />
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
          backgroundColor: '#15171b',
        }}
      >
        {width > 0 && (
          // Sheets are windows of their own, which need this around their gestures.
          <GestureHandlerRootView style={{ width, height }}>
            <GestureDetector gesture={gesture}>
              <Surface
                // A press and a drawing need different handlers.
                key={onDraw ? 'draw' : 'press'}
                // A pressable part would keep the touches for itself.
                {...(onDraw ? drawing.panHandlers : { onPress: press })}
                accessible={false}
                style={{ width, height, overflow: 'hidden' }}
              >
                <Animated.View
                  pointerEvents="box-none"
                  style={[{ width: width * drawn, height: height * drawn, transformOrigin: [0, 0, 0] }, moving]}
                >
                  <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
                    <Image
                      source={source}
                      accessibilityLabel={map.name}
                      contentFit="fill"
                      onLoad={({ source: loaded }) =>
                        loaded.width && loaded.height && setRatio(loaded.width / loaded.height)
                      }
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
                  <Zoom value={zoom}>
                    {names.map(({ name, label, x, y, node }) => (
                      <At key={name} point={{ x, y }} touchable={!!node}>
                        {node ?? (
                          <View
                            style={{
                              borderRadius: 3,
                              paddingHorizontal: 4,
                              backgroundColor: name === chosen ? '#000000' : 'rgba(0,0,0,0.65)',
                              borderWidth: name === chosen ? 1 : 0,
                              borderColor: '#ffffff',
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
                  </Zoom>
                </Animated.View>
                {near > 1.3 && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: 6,
                      top: 6,
                      width: 64,
                      height: 64 / (ratio ?? 1),
                      borderRadius: 4,
                      overflow: 'hidden',
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.4)',
                      backgroundColor: 'rgba(0,0,0,0.8)',
                    }}
                  >
                    <Image source={source} contentFit="fill" style={{ width: '100%', height: '100%' }} />
                    <Animated.View
                      style={[
                        {
                          position: 'absolute',
                          borderWidth: 1.5,
                          borderColor: '#ffffff',
                          backgroundColor: 'rgba(255,255,255,0.15)',
                        },
                        window,
                      ]}
                    />
                  </View>
                )}
              </Surface>
            </GestureDetector>
          </GestureHandlerRootView>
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
      strokeWidth={line * thicker}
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
      strokeWidth={3 * thicker}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** Centered on a point of the map, and as big at every zoom. */
export function At({ point, touchable, children }: { point: ShapePoint; touchable?: boolean; children: ReactNode }) {
  const zoom = use(Zoom);
  const same = useAnimatedStyle(() => ({
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale: drawn / (zoom?.get() ?? drawn) }],
  }));
  return (
    <Animated.View
      pointerEvents={touchable ? 'box-none' : 'none'}
      style={[{ position: 'absolute', left: `${point.x * 100}%`, top: `${point.y * 100}%` }, same]}
    >
      {children}
    </Animated.View>
  );
}
