import { Image, type ImageSource } from 'expo-image';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { move, type Placement, place, type Size } from '@/components/crop';
import { useServer, useText } from './server';
import { useColors } from './theme';
import { Stepper, Txt } from './ui';

const step = 0.25;

/** A picture in the frame it will show in: dragging moves it, the buttons make it larger. */
export function PictureMover({
  source,
  frame,
  at,
  onChange,
}: {
  source: ImageSource | undefined;
  /** Only its proportions matter. */
  frame: Size;
  at: Placement;
  onChange: (at: Placement) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [size, setSize] = useState<Size>();
  const [shown, setShown] = useState<Size>();
  const now = useRef({ size, shown, at, onChange });
  now.current = { size, shown, at, onChange };
  const drag = useMemo(() => {
    let last = { x: 0, y: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Otherwise the page scrolls away under the finger.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        last = { x: 0, y: 0 };
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const { size: picture, shown: box, at: from, onChange: change } = now.current;
        if (picture && box) change(move(picture, box, from, dx - last.x, dy - last.y));
        last = { x: dx, y: dy };
      },
    });
  }, []);
  const drawn = size && shown && place(size, shown, at);
  const zoom = (by: number) => {
    const next = at.zoom + by;
    return next < 1 || next > 3 ? undefined : () => onChange({ ...at, zoom: next });
  };
  return (
    <View style={{ gap: 10 }}>
      <View
        {...drag.panHandlers}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('Set_MoveHint')}
        onLayout={({ nativeEvent: { layout } }) => setShown({ width: layout.width, height: layout.height })}
        style={{
          width: '100%',
          maxWidth: frame.width === frame.height ? 240 : undefined,
          aspectRatio: frame.width / frame.height,
          overflow: 'hidden',
          borderRadius: 12,
          backgroundColor: colors.surface2,
        }}
      >
        <Image
          source={source}
          accessible={false}
          contentFit={drawn ? 'fill' : 'cover'}
          onLoad={({ source: { width, height } }) => setSize({ width, height })}
          style={{ position: 'absolute', ...(drawn ?? { left: 0, top: 0, right: 0, bottom: 0 }) }}
        />
      </View>
      <Txt size="small" tone="subtle">
        {t('Set_MoveHint')}
      </Txt>
      <Stepper label={t('Set_Zoom')} shown={format.percent(at.zoom * 100)} less={zoom(-step)} more={zoom(step)} />
    </View>
  );
}
