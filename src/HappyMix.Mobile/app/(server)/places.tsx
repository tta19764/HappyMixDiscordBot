import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import type { PlaceCard } from '@/api/generated';
import {
  everyPlace,
  groupText,
  kindIcon,
  kindText,
  type PlaceChoice,
  placesFor,
  priceSigns,
  prices,
  usedGroups,
} from '@/places/rules';
import { noon } from '../../src/format';
import { Select } from '../../src/pickers';
import { PlaceMap } from '../../src/places/PlaceMap';
import { Price, Stars } from '../../src/places/parts';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import { BackButton, Button, Empty, Icon, Input, Loaded, Rows, Screen, Txt } from '../../src/ui';

const open = (id: string) => router.push({ pathname: '/place/[id]', params: { id } });

/** Where the members have been, on a map, with their reviews. */
export default function Places() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.places);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Places_Title')}</Txt>
      <Txt tone="muted">{t('Places_Lead')}</Txt>
      <Button kind="primary" icon="plus" onPress={() => router.push('/edit-place')}>
        {t('Places_Add')}
      </Button>
      <Loaded query={query}>{(places) => <Found places={places} />}</Loaded>
    </Screen>
  );
}

function Found({ places }: { places: PlaceCard[] }) {
  const t = useText();
  const { person, format } = useServer();
  const colors = useColors();
  const { height } = useWindowDimensions();
  const [choice, setChoice] = useState<PlaceChoice>(everyPlace);
  const set = (part: Partial<PlaceChoice>) => setChoice((old) => ({ ...old, ...part }));
  const found = placesFor(places, choice);
  const who = [...new Set(places.flatMap(({ visits }) => visits.flatMap((visit) => [visit.userId, ...visit.with])))]
    .map((id) => ({ value: id, label: person(id).name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <>
      <PlaceMap
        // Other filters show another map.
        key={JSON.stringify(choice)}
        places={found}
        height={Math.round(Math.max(280, height * 0.42))}
        onOpen={open}
      />
      {places.length > 0 && (
        <>
          <Input label={t('Places_Search')} value={choice.text} onChangeText={(text) => set({ text })} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Select
              label={t('Places_Kind')}
              value={choice.kind}
              options={[
                { value: '' as const, label: t('Places_AllKinds') },
                ...usedGroups(places).flatMap(({ group, kinds }) => {
                  const name = t(groupText(group));
                  const all = { value: `all-${group}` as const, label: t('Places_AllOf', name), group: name };
                  return [
                    ...(kinds.length > 1 ? [all] : []),
                    ...kinds.map((kind) => ({ value: kind, label: t(kindText(kind)), group: name })),
                  ];
                }),
              ]}
              onChange={(kind) => set({ kind })}
            />
            <Select
              label={t('Places_Price')}
              value={choice.price}
              options={[
                { value: '' as const, label: t('Places_AllPrices') },
                ...prices.map((price) => ({ value: `${price}` as const, label: priceSigns(price) })),
              ]}
              onChange={(price) => set({ price })}
            />
            <Select
              label={t('Places_Who')}
              value={choice.who}
              options={[{ value: '', label: t('Places_Everyone') }, ...who]}
              onChange={(id) => set({ who: id })}
            />
          </View>
        </>
      )}
      {places.length === 0 ? (
        <Empty title={t('Places_Empty')} body={t('Places_EmptyBody')} />
      ) : found.length === 0 ? (
        <Empty title={t('Places_NothingMatches')} />
      ) : (
        <Rows>
          {found.map((place) => (
            <Pressable
              key={place.id}
              accessibilityRole="link"
              onPress={() => open(place.id)}
              style={{ flexDirection: 'row', padding: 14, gap: 12 }}
            >
              <Icon name={kindIcon(place.kind)} color={colors.muted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt bold>{place.name}</Txt>
                <Txt size="small" tone="muted">
                  {t(kindText(place.kind))}
                  {place.price ? ' · ' : ''}
                  {place.price ? <Price price={place.price} /> : null}
                </Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 }}>
                  {place.stars !== null && <Stars stars={place.stars} />}
                  <Txt size="small" tone="subtle">
                    {t('Places_Visits', place.visits.length)}
                    {place.visits[0] ? ` · ${format.date(noon(place.visits[0].day))}` : ''}
                  </Txt>
                </View>
              </View>
            </Pressable>
          ))}
        </Rows>
      )}
    </>
  );
}
