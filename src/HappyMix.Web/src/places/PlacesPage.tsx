import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PageHead } from '@/admin/parts';
import type { PlaceCard } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { EditPlace, EditVisit } from './EditPlace';
import { PlaceMap } from './PlaceMap';
import { PlaceSheet } from './PlaceSheet';
import { Price, Stars } from './parts';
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
} from './rules';

/** Where the members have been, on a map, with their reviews. */
export function PlacesPage({ open }: { open?: string }) {
  const t = useText();
  const { server, queries } = useServer();
  const [adding, setAdding] = useState(false);
  const [there, setThere] = useState<PlaceCard>();
  const navigate = useNavigate();
  const show = (id?: string) =>
    void navigate({ to: '/servers/$serverId/places/{-$place}', params: { serverId: server.id, place: id } });
  const query = useQuery(queries.places);
  const place = query.data?.find(({ id }) => id === open);
  return (
    <>
      <PageHead
        title={t('Places_Title')}
        lead={t('Places_Lead')}
        aside={
          <Button variant="primary" className="max-md:w-full" disabled={!query.data} onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t('Places_Add')}
          </Button>
        }
      />
      <Loaded query={query} skeleton="h-120">
        {(places) => <Places places={places} open={open} show={show} />}
      </Loaded>
      {place && !adding && !there && (
        <PlaceSheet key={place.id} place={place} places={query.data ?? []} close={() => show()} />
      )}
      {adding && (
        <EditPlace
          places={query.data ?? []}
          close={() => setAdding(false)}
          onAdded={show}
          onThere={(twin) => {
            setAdding(false);
            setThere(twin);
          }}
        />
      )}
      {there && <EditVisit place={there} close={() => setThere(undefined)} />}
    </>
  );
}

function Places({ places, open, show }: { places: PlaceCard[]; open?: string; show: (id: string) => void }) {
  const t = useText();
  const { person, format } = useServer();
  const [choice, setChoice] = useState<PlaceChoice>(everyPlace);
  const set = (part: Partial<PlaceChoice>) => setChoice((old) => ({ ...old, ...part }));
  const found = placesFor(places, choice);
  const who = [...new Set(places.flatMap(({ visits }) => visits.flatMap((visit) => [visit.userId, ...visit.with])))]
    .map((id) => ({ id, name: person(id).name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-4">
      {places.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <input
            type="search"
            value={choice.text}
            onChange={(event) => set({ text: event.target.value })}
            aria-label={t('Places_Search')}
            placeholder={t('Places_Search')}
            className={inputClass}
          />
          <select
            aria-label={t('Places_Kind')}
            value={choice.kind}
            onChange={(event) => set({ kind: event.target.value as PlaceChoice['kind'] })}
            className={inputClass}
          >
            <option value="">{t('Places_AllKinds')}</option>
            {usedGroups(places).map(({ group, kinds }) => (
              <optgroup key={group} label={t(groupText(group))}>
                {kinds.length > 1 && <option value={`all-${group}`}>{t('Places_AllOf', t(groupText(group)))}</option>}
                {kinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(kindText(kind))}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <select
            aria-label={t('Places_Price')}
            value={choice.price}
            onChange={(event) => set({ price: event.target.value as PlaceChoice['price'] })}
            className={inputClass}
          >
            <option value="">{t('Places_AllPrices')}</option>
            {prices.map((price) => (
              <option key={price} value={price}>
                {priceSigns(price)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('Places_Who')}
            value={choice.who}
            onChange={(event) => set({ who: event.target.value })}
            className={inputClass}
          >
            <option value="">{t('Places_Everyone')}</option>
            {who.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <PlaceMap
          // Other filters show another map.
          key={JSON.stringify(choice)}
          label={t('Places_Map')}
          places={found}
          shown={open}
          look={found.find(({ id }) => id === open)}
          onOpen={show}
          className="h-[45dvh] min-h-72 lg:h-140"
        />
        {places.length === 0 ? (
          <Empty title={t('Places_Empty')} body={t('Places_EmptyBody')} />
        ) : found.length === 0 ? (
          <Empty title={t('Places_NothingMatches')} />
        ) : (
          <Card className="lg:h-140 lg:overflow-y-auto">
            <ul className="divide-y divide-border">
              {found.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => show(place.id)}
                    className={cn('block w-full p-4 text-left hover:bg-hover', place.id === open && 'bg-surface-2')}
                  >
                    <span className="block font-medium wrap-anywhere">{place.name}</span>
                    <span className="mt-0.5 block text-small text-text-muted">
                      <Icon name={kindIcon(place.kind)} className="mr-1.5 inline size-4.5 align-text-bottom" />
                      {t(kindText(place.kind))}
                      {place.price && (
                        <>
                          {' · '}
                          <Price price={place.price} />
                        </>
                      )}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 text-small">
                      {place.stars !== null && <Stars stars={place.stars} />}
                      <span className="text-text-subtle">
                        {t('Places_Visits', place.visits.length)}
                        {place.visits[0] && ` · ${format.date(noon(place.visits[0].day))}`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
