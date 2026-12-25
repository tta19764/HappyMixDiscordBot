import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { leaveVisit, type PlaceCard, removePlace, removeVisit, type VisitCard } from '@/api/generated';
import { googleMaps } from '@/places/map';
import { kindText, placeParts } from '@/places/rules';
import { useChange } from '../../../src/changes';
import { noon } from '../../../src/format';
import { LoadedPage } from '../../../src/LoadedPage';
import { PlaceMap } from '../../../src/places/PlaceMap';
import { EditVisit, Price, Stars } from '../../../src/places/parts';
import { useServer, useText } from '../../../src/server';
import {
  type Action,
  BackButton,
  Badge,
  Button,
  Confirm,
  Empty,
  Menu,
  PersonRow,
  Rows,
  Screen,
  Txt,
} from '../../../src/ui';

/** A place with everyone's reviews. */
export default function PlacePage() {
  const t = useText();
  const { id, visit } = useLocalSearchParams<{ id: string; visit?: string }>();
  const { queries } = useServer();
  const query = useQuery(queries.places);
  return (
    <LoadedPage query={query} back="/places">
      {(places) => {
        const place = places.find((one) => one.id === id);
        return place ? (
          <Place key={id} place={place} refresh={query.refetch} visiting={visit === '1'} />
        ) : (
          <Screen onRefresh={query.refetch}>
            <BackButton to="/places" />
            <Empty title={query.isFetching ? '…' : t('Places_NothingMatches')} />
          </Screen>
        );
      }}
    </LoadedPage>
  );
}

function Place({ place, refresh, visiting }: { place: PlaceCard; refresh: () => Promise<unknown>; visiting: boolean }) {
  const t = useText();
  const { server, person } = useServer();
  const [editing, setEditing] = useState<VisitCard | 'new' | undefined>(visiting ? 'new' : undefined);
  const [removing, setRemoving] = useState(false);
  const remove = useChange({
    parts: placeParts,
    send: () => removePlace({ path: { guildId: server.id, id: place.id }, throwOnError: true }),
    done: () => t('Places_Removed'),
    after: () => {
      setRemoving(false);
      router.dismissTo('/places');
    },
  });
  const actions: Action[] = [];
  if (place.canChange)
    actions.push({
      icon: 'pencil',
      label: t('Places_ChangePlace'),
      onPress: () => router.push({ pathname: '/edit-place', params: { id: place.id } }),
    });
  if (place.canRemove)
    actions.push({ icon: 'bin', label: t('Places_RemovePlace'), onPress: () => setRemoving(true), danger: true });
  return (
    <Screen
      onRefresh={refresh}
      footer={
        <Button kind="primary" icon="plus" onPress={() => setEditing('new')}>
          {t('Places_AddVisit')}
        </Button>
      }
    >
      <BackButton to="/places" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, gap: 6 }}>
          <Txt size="title">{place.name}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Badge>{t(kindText(place.kind))}</Badge>
            {place.price && (
              <Badge>
                <Price price={place.price} />
              </Badge>
            )}
            {place.stars !== null && <Stars stars={place.stars} number />}
          </View>
        </View>
        {actions.length > 0 && <Menu label={t('Places_Actions', place.name)} actions={actions} />}
      </View>
      <PlaceMap places={[place]} height={200} />
      <Button icon="external" onPress={() => void Linking.openURL(googleMaps(place))}>
        {t('Places_OpenGoogle')}
      </Button>
      {place.visits.length === 0 ? (
        <Empty title={t('Places_NoVisits')} />
      ) : (
        <Rows>
          {place.visits.map((visit) => (
            <Visit key={visit.id} visit={visit} onEdit={() => setEditing(visit)} />
          ))}
        </Rows>
      )}
      <Txt size="caption" tone="subtle">
        {t('Places_AddedBy', person(place.addedBy).name)}
      </Txt>
      {editing && (
        <EditVisit place={place} visit={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />
      )}
      <Confirm
        open={removing}
        close={() => setRemoving(false)}
        title={t('Places_RemovePlace')}
        body={t('Places_RemoveSure')}
        action={t('Places_RemovePlace')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Screen>
  );
}

function Visit({ visit, onEdit }: { visit: VisitCard; onEdit: () => void }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const path = { guildId: server.id, id: visit.id };
  const remove = useChange({
    parts: placeParts,
    send: () => removeVisit({ path, throwOnError: true }),
    done: () => t('Places_Removed'),
  });
  const leave = useChange({
    parts: placeParts,
    send: () => leaveVisit({ path, throwOnError: true }),
    done: () => t('Places_LeftVisit'),
  });
  const mine = visit.userId === session.userId;
  const actions: Action[] = [];
  if (mine) actions.push({ icon: 'pencil', label: t('Places_ChangeVisit'), onPress: onEdit });
  if (visit.with.includes(session.userId))
    actions.push({ icon: 'close', label: t('Places_NotThere'), onPress: () => leave.mutate() });
  if (mine || server.administrator)
    actions.push({ icon: 'bin', label: t('Places_RemoveVisit'), onPress: () => remove.mutate(), danger: true });
  return (
    <View style={{ padding: 14, gap: 6 }}>
      <PersonRow id={visit.userId} note={format.date(noon(visit.day))}>
        <Stars stars={visit.stars} />
        {actions.length > 0 && <Menu label={t('Places_Actions', person(visit.userId).name)} actions={actions} />}
      </PersonRow>
      {visit.text && <Txt selectable>{visit.text}</Txt>}
      {visit.with.length > 0 && (
        <Txt size="small" tone="muted">
          {t('Places_WithPeople', visit.with.map((id) => person(id).name).join(', '))}
        </Txt>
      )}
    </View>
  );
}
