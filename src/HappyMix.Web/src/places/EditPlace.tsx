import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import {
  addPlace,
  addVisit,
  type FoundPlace,
  findPlaces,
  type PlaceCard,
  type PlaceInput,
  savePlace,
  saveVisit,
  type VisitCard,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, LinkButton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Choice, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { googleSearch, type Point } from './map';
import { PlaceMap } from './PlaceMap';
import { PlaceFields, VisitFields } from './parts';
import { alreadyThere, goodVisit, nameFound, newVisit, placeParts, sentVisit, visitOf } from './rules';

function Footer({ form, busy, ready, close }: { form: string; busy: boolean; ready: boolean; close: () => void }) {
  const t = useText();
  return (
    <div className="flex gap-2">
      <Button type="submit" form={form} variant="primary" className="flex-1" busy={busy} disabled={!ready}>
        {t('Plan_Save')}
      </Button>
      <Button onClick={close}>{t('Cancel')}</Button>
    </div>
  );
}

/** A new place with one's own visit, or a place to change. */
export function EditPlace({
  place,
  places,
  close,
  onAdded,
  onThere,
}: {
  place?: PlaceCard;
  places: PlaceCard[];
  close: () => void;
  onAdded?: (id: string) => void;
  /** Adds a visit to a place that is on the map already. */
  onThere?: (place: PlaceCard) => void;
}) {
  const t = useText();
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

  const take = (next: Point, name = '', from: string | null = null) => {
    setLink(from);
    setPoint({ latitude: next.latitude, longitude: next.longitude });
    setLook({ latitude: next.latitude, longitude: next.longitude });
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
    onError: (error) => void toast.error(error.message || t('Error_Save')),
  });
  const here = useMutation({
    mutationFn: () =>
      new Promise<GeolocationPosition>((resolve, reject) => {
        if (!('geolocation' in navigator)) reject(new Error());
        else
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 15_000,
            maximumAge: 30_000,
          });
      }),
    onSuccess: ({ coords }) => take(coords),
    onError: () => void toast.error(t('Places_NoLocation')),
  });
  const save = useChange<Point>({
    refresh: placeParts,
    send: async (at) => {
      const body = { ...about, latitude: at.latitude, longitude: at.longitude, link };
      if (place) await savePlace({ path: { guildId: server.id, id: place.id }, body, throwOnError: true });
      else {
        const { data } = await addPlace({
          path: { guildId: server.id },
          body: { place: body, visit: sentVisit(visit) },
          throwOnError: true,
        });
        onAdded?.(data.id);
      }
    },
    done: 'Places_Saved',
    after: close,
  });
  const inGoogle = googleSearch(text);
  const ready = Boolean(point && about.name.trim() && (place || goodVisit(visit)));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (point && ready) save.mutate(point);
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t(place ? 'Places_ChangePlace' : 'Places_Add')}
      footer={<Footer form="place" busy={save.isPending} ready={ready} close={close} />}
    >
      <form
        className="mb-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim().length > 1) find.mutate();
        }}
      >
        <Field label={t('Places_Find')}>
          <span className="flex gap-2">
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={2000}
              autoComplete="off"
              className={inputClass}
            />
            <Button type="submit" busy={find.isPending} disabled={text.trim().length < 2}>
              {t('Places_FindButton')}
            </Button>
          </span>
        </Field>
        {found?.length === 0 && <p className="text-small text-text-muted">{t('Places_NothingFound')}</p>}
        {found && found.length > 0 && (
          <ul className="space-y-2">
            {found.map((one) => (
              <li key={`${one.latitude} ${one.longitude} ${one.address}`}>
                <Choice onClick={() => take(one, nameFound(one), one.link)}>
                  <span className="min-w-0 text-left">
                    <span className="block font-medium wrap-anywhere">{nameFound(one)}</span>
                    <span className="block text-caption text-text-subtle wrap-anywhere">{one.address}</span>
                  </span>
                </Choice>
              </li>
            ))}
          </ul>
        )}
        {found && found.length > 0 && <p className="text-small text-text-muted">{t('Places_OnlyHouse')}</p>}
        <div>
          {inGoogle && (
            <LinkButton href={inGoogle} target="_blank" rel="noreferrer" className="w-full">
              <Icon name="external" />
              {t('Places_SearchGoogle')}
            </LinkButton>
          )}
          <p className="mt-1 text-caption text-text-subtle">{t('Places_GoogleHint')}</p>
        </div>
        <div>
          <Button busy={here.isPending} onClick={() => here.mutate()} className="w-full">
            <Icon name="pin" />
            {t('Places_HereNow')}
          </Button>
          <p className="mt-1 text-caption text-text-subtle">{t('Places_HereHint')}</p>
        </div>
      </form>
      <form id="place" onSubmit={submit} className="space-y-4">
        <div>
          <p className="mb-1.5 text-small text-text-muted">{t('Places_PickPoint')}</p>
          <PlaceMap
            label={t('Places_Map')}
            places={places.filter(({ id }) => id !== place?.id)}
            look={look}
            picked={point}
            onPick={(at) => {
              setPoint(at);
              setLink(null);
            }}
            className="h-64"
          />
          {link && (
            <p role="status" className="mt-1.5 flex items-start gap-1.5 text-small text-mint">
              <Icon name="check" />
              {t('Places_LinkKept')}
            </p>
          )}
        </div>
        {twin && onThere && (
          <div role="status" className="space-y-2 rounded-control bg-warn-tint p-3 text-small">
            <p>{t('Places_Near', twin.name)}</p>
            <Button onClick={() => onThere(twin)}>{t('Places_VisitThere')}</Button>
          </div>
        )}
        <PlaceFields value={about} onChange={setAbout} />
        {!place && <VisitFields value={visit} onChange={setVisit} />}
      </form>
    </Sheet>
  );
}

/** One's own visit to a place: a new one, or one to change. */
export function EditVisit({ place, visit, close }: { place: PlaceCard; visit?: VisitCard; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [value, setValue] = useState(() => (visit ? visitOf(visit) : newVisit(format.dateOf(new Date()))));
  const save = useChange({
    refresh: placeParts,
    send: () => {
      const body = sentVisit(value);
      return visit
        ? saveVisit({ path: { guildId: server.id, id: visit.id }, body, throwOnError: true })
        : addVisit({ path: { guildId: server.id, id: place.id }, body, throwOnError: true });
    },
    done: 'Places_Saved',
    after: close,
  });
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t(visit ? 'Places_ChangeVisit' : 'Places_AddVisit')}
      description={place.name}
      footer={<Footer form="visit" busy={save.isPending} ready={goodVisit(value)} close={close} />}
    >
      <form
        id="visit"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (goodVisit(value)) save.mutate();
        }}
      >
        <VisitFields value={value} onChange={setValue} />
      </form>
    </Sheet>
  );
}
