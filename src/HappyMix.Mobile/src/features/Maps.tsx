import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MapEntry, MapPicture } from '@/api/generated';
import { cursedItems, difficultyNames, hidingDifficulties, mapSizes } from '@/features/names';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Facts, IconButton, Section, Txt } from '../ui';
import { Dots, SourceLink } from './parts';

/** Maps to choose from by size, and everything known about the chosen one. */
export function Maps({ maps }: { maps: MapEntry[] }) {
  const t = useText();
  const [chosen, setChosen] = useState(maps[0]?.id);
  const map = maps.find(({ id }) => id === chosen) ?? maps[0];
  if (!map) return null;
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Ph_Map')}
          value={map.id}
          onChange={setChosen}
          options={Object.entries(mapSizes).flatMap(([size, label]) =>
            maps
              .filter((item) => item.size === size)
              .map(({ id, name }) => ({ value: id, label: name, hint: t(label) })),
          )}
        />
      </View>
      <Chosen key={map.id} map={map} />
    </>
  );
}

function Chosen({ map }: { map: MapEntry }) {
  const t = useText();
  const { format } = useServer();
  const [open, setOpen] = useState<string>();
  const named = (item: string) => t(cursedItems[item] ?? 'Ph_Cursed');
  const cursed = map.cursed.map((place) => ({
    ...place,
    picture: place.picture && { ...place.picture, label: named(place.item) },
  }));
  const pictures: MapPicture[] = [
    map.plan && { ...map.plan, label: t('Ph_Plan') },
    ...map.hiding,
    ...cursed.map(({ picture }) => picture),
    map.cursedPicture && { ...map.cursedPicture, label: t('Ph_Cursed') },
  ].filter((picture) => picture !== null);
  return (
    <>
      <Section title={map.name}>
        <Facts
          facts={[
            [t('Ph_Size'), t(mapSizes[map.size] ?? 'Ph_Map')],
            [t('Ph_Floors'), format.number(map.floors)],
            [t('Ph_Rooms'), format.number(map.rooms)],
            [t('Ph_Hiding'), format.number(map.hidingRooms.length)],
          ]}
        />
      </Section>
      {map.plan && (
        <Section title={t('Ph_Plan')}>
          <Small picture={{ ...map.plan, label: t('Ph_Plan') }} whole show={setOpen} />
        </Section>
      )}
      <Section title={t('Ph_Hiding')}>
        {map.hidingOpen.length > 0 && (
          <>
            <Txt size="small" tone="muted">
              {t('Ph_HidingOpen')}
            </Txt>
            <Facts
              facts={map.hidingOpen.map((count, index) => [
                t(difficultyNames[hidingDifficulties[index] ?? ''] ?? 'Ph_Diff_custom'),
                String(count),
              ])}
            />
            <Txt size="caption" tone="subtle">
              {t('Ph_HidingPlayers')}
            </Txt>
          </>
        )}
        {map.hiding.length > 0 ? <Pictures pictures={map.hiding} show={setOpen} /> : <Dots texts={map.hidingRooms} />}
      </Section>
      <Section title={t('Ph_Cursed')}>
        {cursed.some(({ picture }) => picture) ? (
          <Pictures
            pictures={cursed.flatMap(({ picture, place }) => (picture ? [{ ...picture, detail: place }] : []))}
            show={setOpen}
          />
        ) : (
          map.cursedPicture && <Small picture={{ ...map.cursedPicture, label: t('Ph_Cursed') }} whole show={setOpen} />
        )}
        <Facts facts={cursed.filter(({ picture }) => !picture).map(({ item, place }) => [named(item), place])} />
      </Section>
      <Section title={t('Ph_FuseBox')}>
        <Txt tone="muted">{map.fuseBox ?? t('Ph_FuseBoxUnknown')}</Txt>
      </Section>
      {map.tips.length > 0 && (
        <Section title={t('Ph_Tips')}>
          <Dots texts={map.tips} />
        </Section>
      )}
      <Txt size="small" tone="subtle">
        {t('Ph_MapSource')}
      </Txt>
      <SourceLink url={map.source} />
      <Large pictures={pictures} open={open} show={setOpen} />
    </>
  );
}

const Pictures = ({ pictures, show }: { pictures: MapPicture[]; show: (large: string) => void }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
    {pictures.map((picture) => (
      <View key={picture.large} style={{ width: '45%', flexGrow: 1 }}>
        <Small picture={picture} show={show} />
        <Txt size="small">{picture.label}</Txt>
        {picture.detail && (
          <Txt size="caption" tone="subtle">
            {picture.detail}
          </Txt>
        )}
      </View>
    ))}
  </View>
);

/** A picture that opens large when pressed. */
function Small({ picture, whole, show }: { picture: MapPicture; whole?: boolean; show: (large: string) => void }) {
  const t = useText();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={t('Ph_OpenPicture', picture.label)}
      onPress={() => show(picture.large)}
    >
      <Image
        source={{ uri: picture.small }}
        contentFit={whole ? 'contain' : 'cover'}
        accessible={false}
        style={{ width: '100%', aspectRatio: whole ? 4 / 3 : 16 / 9, borderRadius: 8, backgroundColor: colors.bg }}
      />
    </Pressable>
  );
}

/** A picture over the page; the arrows go through all of the map's pictures. */
function Large({
  pictures,
  open,
  show,
}: {
  pictures: MapPicture[];
  open: string | undefined;
  show: (large: string | undefined) => void;
}) {
  const t = useText();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const index = pictures.findIndex((picture) => picture.large === open);
  const picture = pictures[index];
  const before = pictures[index - 1];
  const after = pictures[index + 1];
  return (
    <Modal
      visible={picture !== undefined}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => show(undefined)}
    >
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, gap: 4 }}>
          <View style={{ flex: 1 }}>
            <Txt bold lines={1}>
              {picture?.label ?? ''}
            </Txt>
            {picture?.detail && (
              <Txt size="small" tone="muted">
                {picture.detail}
              </Txt>
            )}
          </View>
          {before && <IconButton icon="previous" label={t('Slider_Previous')} onPress={() => show(before.large)} />}
          {after && <IconButton icon="next" label={t('Slider_Next')} onPress={() => show(after.large)} />}
          <IconButton icon="close" label={t('Close')} onPress={() => show(undefined)} />
        </View>
        {picture && (
          <Image
            source={{ uri: picture.large }}
            contentFit="contain"
            accessibilityLabel={picture.label}
            style={{ flex: 1 }}
          />
        )}
      </View>
    </Modal>
  );
}
