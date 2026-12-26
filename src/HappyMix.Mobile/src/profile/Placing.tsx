import { useMemo, useRef } from 'react';
import { type GestureResponderEvent, PanResponder, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import type { MemberCardLayout, MemberCardSpot } from '@/api/generated';
import type { Size } from '@/components/crop';
import { limits, nudge, rests, within, zoomed } from '@/people/layout';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Stepper, Txt } from '../ui';
import { Layers, topOf } from './CardHead';

const apart = ({ nativeEvent: { touches } }: GestureResponderEvent) => {
  const [one, two] = touches;
  return one && two ? Math.hypot(one.pageX - two.pageX, one.pageY - two.pageY) : 0;
};

/** A part of the preview where the picture under it is dragged with one finger and zoomed with two. */
function Zone({
  label,
  picture,
  spot,
  onSpot,
  style,
}: {
  label: string;
  picture: Size | undefined;
  spot: MemberCardSpot;
  onSpot: (spot: MemberCardSpot) => void;
  style: ViewStyle;
}) {
  const frame = useRef<Size>(undefined);
  const now = useRef({ picture, spot, onSpot });
  now.current = { picture, spot, onSpot };
  const drag = useMemo(() => {
    let last = { x: 0, y: 0, apart: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Otherwise the page scrolls away under the finger.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        last = { x: 0, y: 0, apart: apart(event) };
      },
      onPanResponderMove: (event, { dx, dy }) => {
        const { picture: size, onSpot: change } = now.current;
        const between = apart(event);
        if (size && frame.current) {
          const from = now.current.spot;
          const next =
            between && last.apart
              ? zoomed(from, between / last.apart)
              : nudge(size, frame.current, from, dx - last.x, dy - last.y);
          // Several moves can come before the page is drawn again.
          now.current.spot = next;
          change(next);
        }
        last = { x: dx, y: dy, apart: between };
      },
    });
  }, []);
  return (
    <View
      {...drag.panHandlers}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      onLayout={({ nativeEvent: { layout } }) => {
        frame.current = { width: layout.width, height: layout.height };
      }}
      style={style}
    />
  );
}

/** Lies over the preview, so the picture is moved right where it will show. */
export function Placing({
  layout,
  picture,
  onChange,
}: {
  layout: MemberCardLayout;
  picture: Size | undefined;
  onChange: (layout: MemberCardLayout) => void;
}) {
  const t = useText();
  const { rest } = layout;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Zone
        label={t('Card_DragTop')}
        picture={picture}
        spot={layout.top}
        onSpot={(top) => onChange({ ...layout, top })}
        style={rest === 'whole' ? { flex: 1 } : topOf(layout)}
      />
      {rest === 'part' && (
        <Zone
          label={t('Card_DragUnder')}
          picture={picture}
          spot={layout.under}
          onSpot={(under) => onChange({ ...layout, under })}
          style={{ flex: 1 }}
        />
      )}
    </View>
  );
}

/** What is behind the words, how large and how dark. */
export function PictureTool({
  src,
  layout,
  onChange,
  onFollow,
}: {
  src: string;
  layout: MemberCardLayout;
  onChange: (layout: MemberCardLayout) => void;
  /** Lets the big profile follow the mini profile again. */
  onFollow: (() => void) | undefined;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const { rest, top, under } = layout;
  /** One step less or more; nothing at the end. */
  const steps = (
    value: number,
    step: number,
    [least, most]: readonly [number, number],
    set: (value: number) => void,
  ) => {
    const to = (next: number) => (next === value ? undefined : () => set(next));
    return { less: to(within(value - step, least, most)), more: to(within(value + step, least, most)) };
  };
  return (
    <View style={{ gap: 12 }}>
      <Txt size="small" tone="subtle">
        {t('Card_ToolHintApp')}
      </Txt>
      {onFollow && <Button onPress={onFollow}>{t('Card_LikeMini')}</Button>}
      <Txt bold>{t('Card_Rest')}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {rests.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: rest === value }}
            accessibilityLabel={t(`Card_Rest_${value}`)}
            onPress={() => onChange({ ...layout, rest: value })}
            style={{
              flexBasis: '45%',
              flexGrow: 1,
              borderWidth: 2,
              borderRadius: 8,
              borderColor: rest === value ? colors.mint : colors.border,
              overflow: 'hidden',
            }}
          >
            <View style={{ aspectRatio: 1, overflow: 'hidden', backgroundColor: colors.surface }}>
              <Layers src={src} layout={{ ...layout, rest: value }} />
            </View>
            <Txt size="small" style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
              {t(`Card_Rest_${value}`)}
            </Txt>
          </Pressable>
        ))}
      </View>
      <Stepper
        label={t('Set_Zoom')}
        shown={format.percent(top.zoom * 100)}
        {...steps(top.zoom, 0.1, limits.zoom, (zoom) => onChange({ ...layout, top: { ...top, zoom } }))}
      />
      {rest === 'part' && (
        <Stepper
          label={t('Card_ZoomUnder')}
          shown={format.percent(under.zoom * 100)}
          {...steps(under.zoom, 0.1, limits.zoom, (zoom) => onChange({ ...layout, under: { ...under, zoom } }))}
        />
      )}
      <Stepper
        label={t('Card_Height')}
        shown={format.percent(layout.height)}
        {...steps(layout.height, 5, limits.height, (height) => onChange({ ...layout, height }))}
      />
      {rest !== 'none' && (
        <Stepper
          label={t('Card_Dark')}
          shown={format.percent(layout.dark)}
          {...steps(layout.dark, 5, limits.dark, (dark) => onChange({ ...layout, dark }))}
        />
      )}
    </View>
  );
}
