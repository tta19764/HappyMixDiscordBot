import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { PhasmoMap } from '@/api/generated';
import { mapSizes } from '@/features/names';
import { draw, findMaps, mainFloor } from '@/features/plan';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Card, Empty, Input, Loaded, Segments, Txt } from '../ui';
import { MapPage } from './MapPage';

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
      {found.length === 0 && <Empty title={t('Ph_NoMaps')} />}
      {found.map((map) => (
        <MapCard key={map.id} map={map} open={() => open(map.id)} />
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
      <Card style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Thumb map={map} />
        <View style={{ flex: 1, gap: 3 }}>
          <Txt bold>{map.name}</Txt>
          <View style={{ flexDirection: 'row' }}>
            <Badge>{t(mapSizes[full.size] ?? 'Ph_Size')}</Badge>
          </View>
          <Txt size="small" tone="muted">
            {`${t('Ph_Rooms')}: ${full.roomCount} · ${t('Ph_Floors')}: ${full.floors} · ${t('Ph_Hiding')}: ${full.hiding.length}`}
          </Txt>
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

/** The largest floor without names, to know the map by its shape. */
function Thumb({ map }: { map: PhasmoMap }) {
  const colors = useColors();
  const full = map.layouts[0];
  const floor = full && mainFloor(map, full);
  if (!floor) return null;
  const { view, rooms } = draw(floor);
  const pixel = Math.max(view.width, view.height) / 88;
  return (
    <View style={{ width: 104, height: 104, padding: 8, borderRadius: 8, backgroundColor: colors.bg }}>
      <Svg
        width={88}
        height={88}
        viewBox={`${view.x - pixel} ${view.y - pixel} ${view.width + 2 * pixel} ${view.height + 2 * pixel}`}
      >
        {rooms.map(({ name, path }) => (
          <Path key={name} d={path} fill={colors.surface2} stroke={colors.subtle} strokeWidth={pixel} />
        ))}
      </Svg>
    </View>
  );
}
