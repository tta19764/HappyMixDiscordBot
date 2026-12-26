import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { G, Path, Rect, Text } from 'react-native-svg';
import type { MapLayout, PlanFloor } from '@/api/generated';
import { type IconName, type Shape, shapes } from '@/components/icons';
import { furnish } from '@/features/furniture';
import {
  draw,
  fontSize,
  type MarkKind,
  markKinds,
  marksOf,
  place,
  placeStairs,
  stairSigns,
  type Way,
} from '@/features/plan';
import { kindOf } from '@/features/rooms';
import { useText } from '../server';
import { named, useColors } from '../theme';
import { IconButton } from '../ui';
import { useKindColor } from './Signs';

/** The least and the most a cell of the plan is wide before it is zoomed. */
const least = 11;
const most = 44;
const tallest = 440;
const steps = [1, 1.5, 2.25, 3.4];

export function useMarkColor() {
  const colors = useColors();
  return (kind: MarkKind) => named(colors, markKinds[kind].color.replace('c-', '')) ?? colors.muted;
}

/** An icon on the solid tile of a thing. */
function Glyph({ icon, size }: { icon: IconName; size: number }) {
  const colors = useColors();
  return (
    <G x={size * 0.14} y={size * 0.14} scale={(size * 0.72) / 24}>
      {(shapes[icon as keyof typeof shapes] as Shape[]).map((shape) => {
        const path = typeof shape === 'string' ? shape : shape[0];
        return <Path key={path} d={path} fill="none" stroke={colors.bg} strokeWidth={2.5} strokeLinecap="square" />;
      })}
    </G>
  );
}

/** First its edge, which keeps the name readable over the furniture. */
function Name({ lines }: { lines: { text: string; x: number; y: number }[] }) {
  const colors = useColors();
  return [colors.bg, undefined].map((edge) =>
    lines.map((part) => (
      <Text
        key={`${part.y} ${edge}`}
        x={part.x}
        y={part.y}
        textAnchor="middle"
        fontFamily="sans-serif"
        fontSize={fontSize}
        fill={edge ?? colors.text}
        stroke={edge}
        strokeOpacity={0.8}
        strokeWidth={edge && 4}
        strokeLinejoin="round"
      >
        {part.text}
      </Text>
    )),
  );
}

/** One floor from above to press rooms on and to zoom; fingers move it. Names show where they fit. */
export function PlanView({
  floor,
  layout,
  way,
  label,
  shown,
  shade,
  chosen,
  choose,
  children,
}: {
  floor: PlanFloor;
  layout: MapLayout;
  /** Where the stairs of this floor go. */
  way: Way;
  label: string;
  shown: MarkKind[];
  /** Empties the rooms the ghost never picks and takes their color. */
  shade: boolean;
  chosen: string | undefined;
  choose: (room: string | undefined) => void;
  /** Stands beside the zoom: the choice of a floor. */
  children?: ReactNode;
}) {
  const t = useText();
  const colors = useColors();
  const color = useMarkColor();
  const kindColor = useKindColor();
  const across = useRef<ComponentRef<typeof ScrollView>>(null);
  const down = useRef<ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [step, setStep] = useState(0);
  const { view, rooms, stairs, walls } = draw(floor, layout.open);
  const fit = Math.min(width / view.width, tallest / view.height, most);
  const unit = Math.max(fit, least) * (steps[step] ?? 1);
  const size = { width: view.width * unit, height: view.height * unit };
  const height = Math.min(size.height, tallest);
  const inside = rooms.find(({ name }) => name === chosen)?.inside;
  const middle = inside
    ? { x: (inside.x - view.x + inside.width / 2) * unit, y: (inside.y - view.y + inside.height / 2) * unit }
    : { x: size.width / 2, y: size.height / 2 };
  /** How far the plan is moved. */
  const at = useRef({ x: 0, y: 0 });
  const center = () => {
    across.current?.scrollTo({ x: Math.max(0, middle.x - width / 2), animated: false });
    down.current?.scrollTo({ y: Math.max(0, middle.y - height / 2), animated: false });
  };
  // The chosen room, or the middle of the floor, stays in the middle.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pressing a room on the plan doesn't move it.
  useEffect(() => {
    if (width === 0) return;
    const timer = setTimeout(center, 0);
    return () => clearTimeout(timer);
  }, [unit, width]);
  // A room chosen in a list may be outside of what is seen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another room moves the plan.
  useEffect(() => {
    const { x, y } = at.current;
    const seen = middle.x > x + 20 && middle.x < x + width - 20 && middle.y > y + 20 && middle.y < y + height - 20;
    if (chosen && width > 0 && !seen) center();
  }, [chosen]);
  const outline = rooms.find(({ name, open }) => open && name === chosen);
  const line = { strokeWidth: 1.5 / unit, stroke: colors.subtle };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1 }}>{children}</View>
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
        accessibilityLabel={label}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width - 2)}
        style={{
          borderWidth: 1,
          borderColor: colors.borderStrong,
          borderRadius: 8,
          overflow: 'hidden',
          backgroundColor: colors.bg,
          minHeight: 120,
        }}
      >
        {width > 0 && (
          <ScrollView
            ref={down}
            nestedScrollEnabled
            scrollEnabled={size.height > tallest}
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
              scrollEventThrottle={100}
              onScroll={({ nativeEvent }) => {
                at.current.x = nativeEvent.contentOffset.x;
              }}
              contentContainerStyle={{ minWidth: width, justifyContent: 'center' }}
            >
              <Svg
                width={size.width}
                height={size.height}
                viewBox={`${view.x * unit} ${view.y * unit} ${size.width} ${size.height}`}
              >
                <G scale={unit}>
                  {rooms.map((room) => {
                    const empty = shade && layout.noGhost.includes(room.name);
                    const ink = kindColor(kindOf(room.name));
                    return (
                      <G key={room.name}>
                        <Path
                          d={room.path}
                          {...line}
                          opacity={room.open ? 1 : 0.25}
                          fill={empty ? colors.borderStrong : ink}
                          fillOpacity={empty ? 1 : chosen === room.name ? 0.32 : 0.22}
                          onPress={room.open ? () => choose(room.name === chosen ? undefined : room.name) : undefined}
                        />
                        {room.open && !empty && (
                          <Path
                            d={furnish(room.name, room.inside)}
                            fill="none"
                            stroke={ink}
                            strokeOpacity={0.6}
                            strokeWidth={1 / unit}
                            pointerEvents="none"
                          />
                        )}
                      </G>
                    );
                  })}
                  {stairs.map(({ path, steps, open }) => (
                    <G key={path} opacity={open ? 1 : 0.25} pointerEvents="none">
                      <Path
                        d={path}
                        fill={colors.text}
                        fillOpacity={0.16}
                        stroke={colors.text}
                        strokeWidth={2 / unit}
                      />
                      <Path d={steps} fill="none" stroke={colors.text} strokeOpacity={0.55} strokeWidth={1 / unit} />
                    </G>
                  ))}
                  <Path
                    d={walls}
                    fill="none"
                    stroke={colors.muted}
                    strokeWidth={3 / unit}
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />
                  {outline && (
                    <Path
                      d={outline.path}
                      fill="none"
                      stroke={colors.text}
                      strokeWidth={3 / unit}
                      pointerEvents="none"
                    />
                  )}
                </G>
                <G pointerEvents="none">
                  {stairs
                    .filter(({ open }) => open)
                    .map((flight) => {
                      const { x, y, size: side, lines } = placeStairs(flight, t(stairSigns[way].label), unit);
                      return (
                        <G key={flight.path}>
                          <G x={x} y={y}>
                            <Rect
                              width={side}
                              height={side}
                              rx={3}
                              fill={colors.text}
                              stroke={colors.bg}
                              strokeWidth={1}
                            />
                            <Glyph icon={stairSigns[way].icon} size={side} />
                          </G>
                          <Name lines={lines} />
                        </G>
                      );
                    })}
                  {rooms
                    .filter(({ open, name }) => open && !stairs.some((flight) => flight.room === name))
                    .map((room) => {
                      const { lines, marks } = place(room, marksOf(layout, room.name, shown), unit);
                      return (
                        <G key={room.name}>
                          <Name lines={lines} />
                          {marks.map((mark) => (
                            <G key={mark.kind} x={mark.x} y={mark.y}>
                              <Rect
                                width={mark.width}
                                height={mark.size}
                                rx={3}
                                fill={color(mark.kind)}
                                stroke={colors.bg}
                                strokeWidth={1}
                              />
                              <Glyph icon={markKinds[mark.kind].icon} size={mark.size} />
                              {mark.count > 1 && (
                                <Text
                                  x={mark.size * 1.22}
                                  y={mark.size * 0.72}
                                  textAnchor="middle"
                                  fontFamily="sans-serif"
                                  fontSize={mark.size * 0.62}
                                  fontWeight="700"
                                  fill={colors.bg}
                                >
                                  {mark.count}
                                </Text>
                              )}
                            </G>
                          ))}
                        </G>
                      );
                    })}
                </G>
              </Svg>
            </ScrollView>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
