import { Image } from 'expo-image';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';
import type { LineupMap, ShapePoint } from '@/api/generated';
import { middle, polygon } from '@/features/lineups/shapes';
import { useColors } from '../../theme';
import { Txt, useSource } from '../../ui';

const part = (value: number) => Math.min(1, Math.max(0, value));

/** The map's picture with things drawn over it; points are parts of its width and height. */
export function MapBoard({
  map,
  children,
  over,
  onPress,
  onDraw,
}: {
  map: LineupMap;
  /** Shapes, in a box of 100 by 100. */
  children?: ReactNode;
  /** Buttons and names, placed in percent. */
  over?: ReactNode;
  onPress?: (point: ShapePoint) => void;
  /** Where a finger went down and up. The page doesn't scroll while this is set. */
  onDraw?: (from: ShapePoint, to: ShapePoint) => void;
}) {
  const colors = useColors();
  const source = useSource(map.imageUrl);
  const [ratio, setRatio] = useState(1);
  const box = useRef({ width: 1, height: 1 });
  const draw = useRef(onDraw);
  draw.current = onDraw;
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
  const inside = (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
        <Image
          source={source}
          accessibilityLabel={map.name}
          contentFit="fill"
          onLoad={({ source: { width, height } }) => width && height && setRatio(width / height)}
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
      {over}
    </>
  );
  const style = {
    width: '100%',
    aspectRatio: ratio,
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  } as const;
  const measure = ({ nativeEvent: { layout } }: { nativeEvent: { layout: { width: number; height: number } } }) => {
    box.current = { width: layout.width, height: layout.height };
  };
  if (onDraw)
    return (
      <View {...drawing.panHandlers} onLayout={measure} style={style}>
        {inside}
      </View>
    );
  return (
    <Pressable
      disabled={!onPress}
      onLayout={measure}
      onPress={({ nativeEvent: { locationX, locationY } }) =>
        onPress?.({ x: part(locationX / box.current.width), y: part(locationY / box.current.height) })
      }
      style={style}
    >
      {inside}
    </Pressable>
  );
}

/** The colors stay the same in every theme, because the pictures do. */
export const ink = { sky: '#6cb8f2', amber: '#f2b64b', mint: '#72ddb4' };
const looks = {
  plain: ['#ffffff', 0.08, '#ffffff80'],
  spot: [ink.sky, 0.2, ink.sky],
  chosen: [ink.amber, 0.35, ink.amber],
  from: [ink.mint, 0.3, ink.mint],
} as const;

export function MapShape({ points, look }: { points: ShapePoint[]; look: keyof typeof looks }) {
  if (points.length === 0) return null;
  const [fill, fillOpacity, stroke] = looks[look];
  return (
    <Polygon
      points={polygon(points)}
      fill={fill}
      fillOpacity={fillOpacity}
      stroke={stroke}
      strokeWidth={2}
      vectorEffect="non-scaling-stroke"
    />
  );
}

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

/** In the middle of a shape on the map. */
export function Placed({
  points,
  touchable,
  children,
}: {
  points: ShapePoint[];
  touchable?: boolean;
  children: ReactNode;
}) {
  const { x, y } = middle(points);
  return (
    <View
      pointerEvents={touchable ? 'box-none' : 'none'}
      style={{
        position: 'absolute',
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
      }}
    >
      {children}
    </View>
  );
}

/** A spot's name on the map. */
export const MapName = ({ faded, children }: { faded?: boolean; children: string }) => (
  <View
    style={{ borderRadius: 3, paddingHorizontal: 4, backgroundColor: 'rgba(0,0,0,0.65)', opacity: faded ? 0.5 : 1 }}
  >
    <Txt lines={1} style={{ fontSize: 10, lineHeight: 14, color: '#ffffff' }}>
      {children}
    </Txt>
  </View>
);
