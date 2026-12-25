import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { addPlace, type FoundPlace, findPlaces, type PlaceCard, type PlaceInput, savePlace } from '@/api/generated';
import { googleSearch, type Point } from '@/places/map';
import { alreadyThere, goodVisit, nameFound, newVisit, placeParts, sentVisit } from '@/places/rules';
import { useChange } from '../../src/changes';
import { LoadedPage } from '../../src/LoadedPage';
import { Choice } from '../../src/pickers';
import { readHere } from '../../src/places/here';
import { PlaceMap } from '../../src/places/PlaceMap';
import { PlaceFields, VisitFields } from '../../src/places/parts';
import { useServer, useText } from '../../src/server';
import { BackButton, Button, Card, Input, Screen, Txt, useToast } from '../../src/ui';

/** A new place with one's own visit, or a place to change. */
export default function EditPlacePage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { queries } = useServer();
  return (
    <LoadedPage query={useQuery(queries.places)} back="/places">
      {(places) => <EditPlace key={id} places={places} place={places.find((one) => one.id === id)} />}
    </LoadedPage>
  );
}

function EditPlace({ place, places }: { place?: PlaceCard; places: PlaceCard[] }) {
  const t = useText();
  const toast = useToast();
  const { server, format } = useServer();
  const [about, setAbout] = useState<Pick<PlaceInput, 'name' | 'kind' | 'price'>>(
    place ? { name: place.name, kind: place.kind, price: place.price } : { name: '', kind: 'cafe', price: null },
  );
  const [point, setPoint] = useState<Point | undefined>(place);
  const [look, setLook] = useState<Point | undefined>(place);
  // Only while the spot is the one the link leads to.
  const [link, setLink] = useState(place?.link ?? null);
  const [visit, setVisit] = useState(() => newVisit(format.dateOf(new Date())));
  const [text, setText] = useState('');
  const [found, setFound] = useState<FoundPlace[]>();
  const [filled, setFilled] = useState('');
  const twin = !place && point && alreadyThere(places, point);

  const take = ({ latitude, longitude }: Point, name = '', from: string | null = null) => {
    setLink(from);
    setPoint({ latitude, longitude });
    setLook({ latitude, longitude });
    setFound(undefined);
    if (!name || place) return;
    // A name someone typed themselves stays.
    if (!about.name.trim() || about.name === filled) setAbout({ ...about, name });
    setFilled(name);
  };
  const find = useMutation({
    mutationFn: async () =>
      (await findPlaces({ path: { guildId: server.id }, body: { text }, throwOnError: true })).data,
    onSuccess: (list) => {
      const [only] = list;
      if (only && list.length === 1) take(only, nameFound(only), only.link);
      else setFound(list);
    },
    onError: (error) => toast({ text: error.message || t('Error_Save'), bad: true }),
  });
  const here = useMutation({
    mutationFn: readHere,
    onSuccess: (at) => take(at),
    onError: () => toast({ text: t('Places_NoLocation'), bad: true }),
  });
  const save = useChange<Point, string | undefined>({
    parts: placeParts,
    send: async (at) => {
      const body = { ...about, latitude: at.latitude, longitude: at.longitude, link };
      if (place) {
        await savePlace({ path: { guildId: server.id, id: place.id }, body, throwOnError: true });
        return undefined;
      }
      const { data } = await addPlace({
        path: { guildId: server.id },
        body: { place: body, visit: sentVisit(visit) },
        throwOnError: true,
      });
      return data.id;
    },
    done: () => t('Places_Saved'),
    after: (_, id) => (id ? router.replace({ pathname: '/place/[id]', params: { id } }) : router.back()),
  });
  const ready = Boolean(point && about.name.trim() && (place || goodVisit(visit)));
  const inGoogle = googleSearch(text);
  const search = () => {
    if (text.trim().length > 1) find.mutate();
  };
  return (
    <Screen
      footer={
        <Button
          kind="primary"
          busy={save.isPending}
          disabled={!ready}
          onPress={() => {
            if (point) save.mutate(point);
          }}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <BackButton to="/places" />
      <Txt size="title">{t(place ? 'Places_ChangePlace' : 'Places_Add')}</Txt>
      <Input
        label={t('Places_Find')}
        value={text}
        onChangeText={setText}
        maxLength={2000}
        returnKeyType="search"
        onSubmitEditing={search}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          icon="search"
          busy={find.isPending}
          disabled={text.trim().length < 2}
          onPress={search}
          style={{ flex: 1 }}
        >
          {t('Places_FindButton')}
        </Button>
        <Button icon="pin" busy={here.isPending} onPress={() => here.mutate()} style={{ flex: 1 }}>
          {t('Places_HereNow')}
        </Button>
      </View>
      <Txt size="caption" tone="subtle">
        {t('Places_HereHint')}
      </Txt>
      {found?.length === 0 && <Txt tone="muted">{t('Places_NothingFound')}</Txt>}
      {found?.map((one) => (
        <Choice
          key={`${one.latitude} ${one.longitude} ${one.address}`}
          label={nameFound(one)}
          hint={one.address ?? undefined}
          selected={false}
          onPress={() => take(one, nameFound(one), one.link)}
        />
      ))}
      {found && found.length > 0 && <Txt tone="muted">{t('Places_OnlyHouse')}</Txt>}
      {inGoogle && (
        <Button icon="external" onPress={() => void Linking.openURL(inGoogle)}>
          {t('Places_SearchGoogle')}
        </Button>
      )}
      <Txt size="caption" tone="subtle">
        {t('Places_GoogleHint')}
      </Txt>
      <Txt size="small" tone="muted">
        {t('Places_PickPoint')}
      </Txt>
      <PlaceMap
        places={places.filter(({ id }) => id !== place?.id)}
        look={look}
        picked={point}
        height={280}
        onPick={(at) => {
          setPoint(at);
          setLink(null);
        }}
      />
      {link && (
        <Txt size="small" tone="mint">
          {t('Places_LinkKept')}
        </Txt>
      )}
      {twin && (
        <Card style={{ gap: 10 }}>
          <Txt>{t('Places_Near', twin.name)}</Txt>
          <Button onPress={() => router.replace({ pathname: '/place/[id]', params: { id: twin.id, visit: '1' } })}>
            {t('Places_VisitThere')}
          </Button>
        </Card>
      )}
      <PlaceFields value={about} onChange={setAbout} />
      {!place && <VisitFields value={visit} onChange={setVisit} />}
    </Screen>
  );
}
