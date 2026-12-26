import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import type { PhasmoMap } from '@/api/generated';
import { furnish } from '@/features/furniture';
import { mapSizes } from '@/features/names';
import { draw, findMaps, mainFloor } from '@/features/plan';
import { bySize, kindOf, roomKindList, sizeLook } from '@/features/rooms';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Card, Empty, Input, Loaded, Segments, Txt } from '../ui';
import { MapPage } from './MapPage';
import { Legend, MapFacts, MapTags, SizeBars, useKindColor } from './Signs';

/** Every map to look for, or one of them with its plan. */
export function Maps({ map: id, onMap }: { map: string | undefined; onMap: (map: string) => void }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.phasmoMaps)}>
      {(maps) => {
        const map = maps.find((item) => item.id === id);
        return map ? <MapPage key={map.id} map={map} /> : <List maps={maps} open={onMap} />;
      }}
    </Loaded>
  );
}

function List({ maps, open }: { maps: PhasmoMap[]; open: (map: string) => void }) {
  const t = useText();
  const [text, setText] = useState('');
  const [size, setSize] = useState('');
  const found = findMaps(maps, text, size);
  return (
    <>
      <Input label={t('Ph_MapSearch')} value={text} onChangeText={setText} />
      <Segments
        value={size}
        onChange={setSize}
        options={[
          { value: '', label: t('Ph_AnySize') },
          ...Object.entries(mapSizes).map(([value, label]) => ({ value, label: t(label) })),
        ]}
      />
      <Legend kinds={roomKindList} stairs="both" />
      {found.length === 0 && <Empty title={t('Ph_NoMaps')} />}
      {bySize(found).map(({ size: own, maps: group }) => (
        <View key={own} style={{ gap: 12, paddingTop: 6 }}>
          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <SizeBars size={own} />
              <Txt size="heading">{t(sizeLook(own).title)}</Txt>
            </View>
            <Txt size="small" tone="muted">
              {t(size && size !== own ? 'Ph_SmallerPart' : sizeLook(own).hint)}
            </Txt>
          </View>
          {group.map((map) => (
            <MapCard key={map.id} map={map} open={() => open(map.id)} />
          ))}
        </View>
      ))}
    </>
  );
}

function MapCard({ map, open }: { map: PhasmoMap; open: () => void }) {
  const t = useText();
  const full = map.layouts[0];
  if (!full) return null;
  const more = [
    map.unlockLevel > 0 && t('Ph_UnlockLevel', map.unlockLevel),
    map.layouts.length > 1 && t('Ph_Restricted', map.layouts.length - 1),
  ].filter(Boolean);
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={map.name} onPress={open}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <Thumb map={map} />
        <View style={{ gap: 8, padding: 14 }}>
          <Txt bold>{map.name}</Txt>
          <MapTags map={map} layout={full} />
          <MapFacts layout={full} />
          {more.length > 0 && (
            <Txt size="caption" tone="subtle">
              {more.join(' · ')}
            </Txt>
          )}
        </View>
      </Card>
    </Pressable>
  );
}

const height = 150;

/** The largest floor without names, to know the map by its shape and its kinds of rooms. */
function Thumb({ map }: { map: PhasmoMap }) {
  const colors = useColors();
  const color = useKindColor();
  const [width, setWidth] = useState(0);
  const full = map.layouts[0];
  const floor = full && mainFloor(map, full);
  if (!floor) return null;
  const { view, rooms, stairs, walls } = draw(floor);
  const pixel = Math.max(view.width / Math.max(width, 1), view.height / height);
  return (
    <View
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width - 24)}
      style={{ height: height + 24, padding: 12, backgroundColor: colors.bg }}
    >
      {width > 0 && (
        <Svg width={width} height={height} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}>
          {rooms.map(({ name, path, inside }) => {
            const ink = color(kindOf(name));
            return (
              <G key={name}>
                <Path d={path} fill={ink} fillOpacity={0.3} stroke={colors.subtle} strokeWidth={pixel} />
                <Path
                  d={furnish(name, inside)}
                  fill="none"
                  stroke={ink}
                  strokeOpacity={0.6}
                  strokeWidth={0.75 * pixel}
                />
              </G>
            );
          })}
          {stairs.map(({ path, steps }) => (
            <G key={path}>
              <Path d={path} fill={colors.text} fillOpacity={0.16} />
              <Path d={path + steps} fill="none" stroke={colors.text} strokeOpacity={0.7} strokeWidth={0.75 * pixel} />
            </G>
          ))}
          <Path d={walls} fill="none" stroke={colors.muted} strokeWidth={2 * pixel} strokeLinejoin="round" />
        </Svg>
      )}
    </View>
  );
}
