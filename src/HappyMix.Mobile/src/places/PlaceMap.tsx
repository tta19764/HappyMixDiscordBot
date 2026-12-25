import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, PanResponder, Pressable, View } from 'react-native';
import type { PlaceKind } from '@/api/generated';
import type { IconName } from '@/components/icons';
import {
  type Box,
  dragged,
  labelRoom,
  labelWidth,
  type MapView,
  marksOf,
  namedMarks,
  onMap,
  type Point,
  pointAt,
  tilesOf,
  viewOf,
  zoomed,
} from '@/places/map';
import { digitsOf, kindText } from '@/places/rules';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Icon, Txt } from '../ui';

interface MapPlace extends Point {
  id: string;
  name: string;
  kind: PlaceKind;
  stars: number | null;
}

/** OpenStreetMap asks apps to say who they are. */
const headers = { 'User-Agent': 'HappyMix/1.0 (Android; +https://github.com/tta19764/HappyMixDiscordBot)' };
/** A finger that moves less than this pressed a spot. */
const still = 8;
const markWidth = 64;

/** OpenStreetMap with places on it. One finger moves it, two make it larger; the page doesn't scroll under them. */
export function PlaceMap({
  places,
  look,
  picked,
  height,
  onPick,
  onOpen,
}: {
  places: MapPlace[];
  /** Moves the map there each time it changes; without it the map shows all places. */
  look?: Point;
  picked?: Point;
  height: number;
  onPick?: (point: Point) => void;
  onOpen?: (id: string) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const [box, setBox] = useState<Box>({ width: 0, height: 0 });
  const [moved, setMoved] = useState<MapView>();
  const view = moved ?? viewOf(look ? [look] : places, box);
  const now = useRef({ view, box, onPick });
  now.current = { view, box, onPick };
  const { latitude, longitude } = look ?? {};
  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return;
    setMoved((old) => (old ? { latitude, longitude, zoom: Math.max(old.zoom, 14) } : undefined));
  }, [latitude, longitude]);

  const fingers = useMemo(() => {
    type Spot = { x: number; y: number };
    let corner: Spot = { x: 0, y: 0 };
    let last: Spot[] = [];
    let press: Spot | undefined;
    const middle = ([a, b = a]: Spot[]): Spot | undefined => a && b && { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const apart = ([a, b]: Spot[]) => (a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : undefined);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { pageX, pageY, locationX, locationY } }) => {
        corner = { x: pageX - locationX, y: pageY - locationY };
        press = { x: locationX, y: locationY };
        last = [press];
      },
      onPanResponderMove: ({ nativeEvent: { touches } }) => {
        const spots = [...touches]
          .sort((a, b) => Number(a.identifier) - Number(b.identifier))
          .slice(0, 2)
          .map(({ pageX, pageY }) => ({ x: pageX - corner.x, y: pageY - corner.y }));
        const [first] = spots;
        if (press && first && spots.length === 1 && Math.hypot(first.x - press.x, first.y - press.y) < still) return;
        press = undefined;
        const [from, to] = [middle(last), middle(spots)];
        // A finger that came or went doesn't move the map.
        if (from && to && spots.length === last.length) {
          const next = dragged(now.current.view, to.x - from.x, to.y - from.y);
          const [before, after] = [apart(last), apart(spots)];
          const shown =
            before && after ? zoomed(next, next.zoom + Math.log2(after / before), now.current.box, to) : next;
          now.current.view = shown;
          setMoved(shown);
        }
        last = spots;
      },
      onPanResponderRelease: () => {
        if (press) now.current.onPick?.(pointAt(press.x, press.y, now.current.view, now.current.box));
        press = undefined;
      },
    });
  }, []);

  const marks = box.width > 0 ? marksOf(places, view, box, 52) : [];
  const named = namedMarks(marks, ({ name, kind }) => labelWidth(name, t(kindText(kind))));
  const mark = picked && onMap(picked, view, box);
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => setBox({ width: layout.width, height: layout.height })}
      style={{
        height,
        overflow: 'hidden',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface2,
      }}
    >
      <View
        {...fingers.panHandlers}
        accessible
        accessibilityLabel={t('Places_Map')}
        style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
          {box.width > 0 &&
            tilesOf(view, box).map((one) => (
              <Image
                key={one.key}
                source={{ uri: one.url, headers }}
                contentFit="fill"
                style={{
                  position: 'absolute',
                  left: one.left,
                  top: one.top,
                  width: one.size + 0.5,
                  height: one.size + 0.5,
                }}
              />
            ))}
        </View>
      </View>
      {marks.map(({ x, y, places: here }) => {
        const [first] = here;
        if (!first) return null;
        const single = here.length === 1;
        const label = single && named.has(first.id);
        const width = label ? labelRoom.most : markWidth;
        return (
          <Pressable
            key={here.map(({ id }) => id).join()}
            accessibilityRole="button"
            accessibilityLabel={single ? `${first.name}, ${t(kindText(first.kind))}` : t('Places_Several', here.length)}
            disabled={!onOpen}
            hitSlop={6}
            onPress={() => {
              // Several at the very same spot never come apart, so the first one opens.
              if (single || view.zoom >= 17.5) onOpen?.(first.id);
              else setMoved(viewOf(here, box, 18));
            }}
            style={{
              position: 'absolute',
              left: x - width / 2,
              top: y - 34,
              width,
              alignItems: 'center',
            }}
          >
            <View
              style={{
                minHeight: 32,
                minWidth: 32,
                paddingHorizontal: 9,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 16,
                borderWidth: 2,
                borderColor: '#fff',
                backgroundColor: colors.brand,
              }}
            >
              <Txt size="small" bold tone="brandInk" lines={1}>
                {single
                  ? first.stars === null
                    ? '★'
                    : `★ ${format.number(first.stars, digitsOf(first.stars))}`
                  : here.length}
              </Txt>
            </View>
            {label && (
              <View
                style={{
                  maxWidth: labelRoom.most,
                  marginTop: 3,
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 4,
                  alignItems: 'center',
                  backgroundColor: colors.surface,
                }}
              >
                <Txt size="caption" bold lines={1}>
                  {first.name}
                </Txt>
                <Txt size="caption" tone="muted" lines={1} style={{ fontSize: 11, lineHeight: 14 }}>
                  {t(kindText(first.kind))}
                </Txt>
              </View>
            )}
          </Pressable>
        );
      })}
      {mark && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: mark.x - 12,
            top: mark.y - 12,
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 4,
            borderColor: '#fff',
            backgroundColor: colors.danger,
          }}
        />
      )}
      <View style={{ position: 'absolute', right: 8, top: 8, gap: 8 }}>
        <MapButton icon="plus" label={t('Places_ZoomIn')} onPress={() => setMoved(zoomed(view, view.zoom + 1, box))} />
        <MapButton label={t('Places_ZoomOut')} onPress={() => setMoved(zoomed(view, view.zoom - 1, box))} />
        {places.length > 0 && (
          <MapButton icon="map" label={t('Places_ShowAll')} onPress={() => setMoved(viewOf(places, box))} />
        )}
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
        style={{ position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 6, backgroundColor: colors.surface }}
      >
        <Txt size="caption" tone="muted">
          © OpenStreetMap contributors
        </Txt>
      </Pressable>
    </View>
  );
}

function MapButton({ icon, label, onPress }: { icon?: IconName; label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        backgroundColor: pressed ? colors.surface2 : colors.surface,
      })}
    >
      {icon ? <Icon name={icon} /> : <View style={{ width: 14, height: 2, backgroundColor: colors.text }} />}
    </Pressable>
  );
}
