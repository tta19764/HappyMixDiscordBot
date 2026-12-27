import { type ComponentRef, use, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Lineup, LineupMap, MapZone } from '@/api/generated';
import { byZone, called, spotAt, zones } from '@/features/lineups/shapes';
import { zoneLooks } from '@/features/names';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { Button, Card, Empty, Input, ScrollTo, Segments, Toggle, Txt } from '../../ui';
import { AllShapes, MapBoard, MapShape, ZoneDot } from './MapBoard';
import { RenameSheet } from './RenameSheet';

const same = (one: string | null, other: string) => one?.toLocaleLowerCase() === other.toLocaleLowerCase();

/** A map to look at: where places are and what they are called. Nothing can be changed here by accident. */
export function MapLook({
  map,
  lineups,
  onLineups,
}: {
  map: LineupMap;
  lineups: Lineup[];
  onLineups: (spot: string) => void;
}) {
  const t = useText();
  const colors = useColors();
  const scrollTo = use(ScrollTo);
  const [zone, setZone] = useState<MapZone | 'all'>('all');
  const [names, setNames] = useState(true);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string>();
  const [renaming, setRenaming] = useState(false);
  const board = useRef<ComponentRef<typeof View>>(null);
  const spot = map.positions.find(({ name }) => name === chosen);
  const here = (name: string) => lineups.filter((lineup) => lineup.map === map.id && same(lineup.landing, name)).length;
  const from = (name: string) =>
    lineups.filter((lineup) => lineup.map === map.id && lineup.side && same(lineup.throwFrom, name)).length;
  const shown = map.positions.filter((position) => zone === 'all' || position.zone === zone);
  const found = shown.filter((position) => called(position, text));
  const drawn = zones.filter((one) => map.positions.some((position) => position.zone === one));
  return (
    <>
      {map.imageUrl ? (
        <>
          <Segments
            value={zone}
            onChange={(value) => {
              setZone(value);
              setChosen(undefined);
            }}
            options={[
              { value: 'all' as const, label: t('Ln_AnyGrenade') },
              ...drawn.map((value) => ({ value, label: t(zoneLooks[value][0]), dot: zoneLooks[value][1] })),
            ]}
          />
          <View ref={board} collapsable={false}>
            <MapBoard
              map={map}
              above={<Toggle label={t('Ln_ShowNames')} value={names} onChange={setNames} />}
              named={names ? shown : spot ? [spot] : []}
              chosen={chosen}
              focus={spot?.shape ?? (zone === 'all' ? undefined : shown.flatMap(({ shape }) => shape))}
              onPress={(point) => {
                const pressed = spotAt(shown, point) ?? spotAt(map.positions, point);
                setChosen(pressed?.name === chosen ? undefined : pressed?.name);
                if (pressed && zone !== 'all' && pressed.zone !== zone) setZone('all');
              }}
            >
              <AllShapes positions={map.positions} look={(one) => (shown.includes(one) ? 'plain' : 'faint')} />
              {spot && <MapShape points={spot.shape} look="chosen" />}
            </MapBoard>
          </View>
          {spot ? (
            <Card style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {spot.zone && <ZoneDot zone={spot.zone} />}
                <Txt size="heading" style={{ flex: 1 }}>
                  {spot.label}
                </Txt>
              </View>
              <Txt size="small" tone="muted">
                {[spot.label !== spot.name && spot.name, spot.zone && t(zoneLooks[spot.zone][0])]
                  .filter(Boolean)
                  .join(' · ')}
              </Txt>
              {spot.shape.length === 0 && (
                <Txt size="small" tone="warn">
                  {t('Ln_NoShape')}
                </Txt>
              )}
              {from(spot.name) > 0 && (
                <Txt size="small" tone="muted">
                  {t('Ln_FromHere', from(spot.name))}
                </Txt>
              )}
              {here(spot.name) > 0 && (
                <Txt size="small" tone="muted">
                  {t('Ln_LandsHere', here(spot.name))}
                </Txt>
              )}
              <Button icon="pencil" onPress={() => setRenaming(true)}>
                {t('Ln_Rename')}
              </Button>
              {here(spot.name) + from(spot.name) > 0 && (
                <Button icon="lineup" onPress={() => onLineups(spot.name)}>
                  {t('Ln_SeeLineups')}
                </Button>
              )}
            </Card>
          ) : (
            <Txt size="small" tone="muted">
              {t('Ln_LookHint')}
            </Txt>
          )}
        </>
      ) : (
        <Empty title={t('Ln_NoPicture')} body={t('Ln_NoPictureBody')} />
      )}
      <Input label={t('Ln_FindSpot')} value={text} onChangeText={setText} />
      {found.length === 0 && <Txt tone="muted">{t('Ln_NoSpot')}</Txt>}
      {byZone(found).map(({ zone: one, positions }) => (
        <View key={one ?? 'none'} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {one && <ZoneDot zone={one} />}
            <Txt bold>{`${t(one ? zoneLooks[one][0] : 'Ln_NoZone')} (${positions.length})`}</Txt>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {positions.map(({ name, label, shape }) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected: name === chosen }}
                onPress={() => {
                  setChosen(name === chosen ? undefined : name);
                  // The list is below the map.
                  if (board.current) scrollTo(board.current);
                }}
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: name === chosen ? colors.mint : colors.border,
                }}
              >
                <Txt tone={shape.length === 0 ? 'subtle' : undefined}>
                  {here(name) > 0 ? `${label} · ${here(name)}` : label}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      {renaming && spot && (
        <RenameSheet
          map={map.id}
          position={spot}
          close={(name) => {
            setRenaming(false);
            if (name) setChosen(name);
          }}
        />
      )}
    </>
  );
}
