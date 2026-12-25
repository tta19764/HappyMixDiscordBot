import { useIsFocused, usePathname } from 'expo-router';
import { createContext, use, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type CSSAnimationProperties, useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { type Move, moves, type Part, sceneOf, scenes, stage, takeStage } from '@/shell/scenes';
import { useText } from './server';
import { useColors } from './theme';

/** The page in a place of the bar, whose own address says only which place it is. */
export const PageKey = createContext<string | null>(null);

/** The steps of a move as Reanimated plays them; distances grow with the drawing. */
function motion({ seconds, even, ...move }: Move, late: number, scale: number, times: number): CSSAnimationProperties {
  const count = Math.max(
    ...[move.x, move.y, move.turn, move.wide, move.tall, move.shown].map((all) => all?.length ?? 0),
  );
  const steps = Array.from({ length: count }, (_, step) => {
    const at = (values: number[] | undefined, usual: number) => values?.[step] ?? values?.at(-1) ?? usual;
    return [
      `${(step / (count - 1)) * 100}%`,
      {
        transform: [
          { translateX: at(move.x, 0) * scale },
          { translateY: at(move.y, 0) * scale },
          { rotate: `${at(move.turn, 0)}deg` },
          { scaleX: at(move.wide, 1) },
          { scaleY: at(move.tall, 1) },
        ],
        opacity: at(move.shown, 1),
      },
    ];
  });
  return {
    animationName: Object.fromEntries(steps),
    animationDuration: `${seconds}s`,
    animationDelay: `${-late * seconds}s`,
    animationTimingFunction: even ? 'linear' : 'ease-in-out',
    animationIterationCount: times,
  };
}

/** The drawing that belongs to the open page, as on the site. It rests when the phone asks for less motion. */
export function Scene({ width, times = Number.POSITIVE_INFINITY }: { width: number; times?: number }) {
  const colors = useColors();
  const pathname = usePathname();
  const place = use(PageKey);
  // A screen under another one keeps its own.
  const [name] = useState(() => sceneOf(place ?? pathname));
  const front = useIsFocused();
  const still = useReducedMotion();
  const scale = width / stage.width;
  return (
    <View
      style={{ width, height: stage.height * scale }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      {(scenes[name] as Part[]).map((part) => {
        const [x, y] = part.at ?? [stage.width / 2, stage.height / 2];
        const picture = (
          <Svg viewBox={`0 0 ${stage.width} ${stage.height}`} width="100%" height="100%" fill="none">
            <Path
              d={part.d}
              stroke={part.bright ? colors.mint : colors.subtle}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        );
        const key = part.d + part.move;
        if (!part.move || still || !front)
          return (
            <View key={key} style={StyleSheet.absoluteFill}>
              {picture}
            </View>
          );
        return (
          <Animated.View
            key={key}
            style={[
              StyleSheet.absoluteFill,
              { transformOrigin: [x * scale, y * scale, 0] },
              motion(moves[part.move], part.late ?? 0, scale, times),
            ]}
          >
            {picture}
          </Animated.View>
        );
      })}
    </View>
  );
}

/** While something loads. Quick answers show nothing in between; of several parts only the first plays the scene. */
export function Coming() {
  const t = useText();
  const pathname = usePathname();
  const place = use(PageKey);
  const [page] = useState(() => place ?? pathname);
  const [slow, setSlow] = useState(false);
  const [mine, setMine] = useState(false);
  useEffect(() => {
    const leave = takeStage(page);
    setMine(leave !== undefined);
    const timer = setTimeout(() => setSlow(true), 250);
    return () => {
      clearTimeout(timer);
      leave?.();
    };
  }, [page]);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('Loading')}
      style={{ minHeight: mine ? 176 : 96, alignItems: 'center', justifyContent: 'center' }}
    >
      {slow && <Scene width={mine ? 168 : 72} />}
    </View>
  );
}
