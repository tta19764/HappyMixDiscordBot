import { useId, useState } from 'react';
import {
  addLineup,
  type Lineup,
  type LineupMap,
  type ShapePoint,
  saveLineup,
  type UtilityKind,
  type UtilitySide,
} from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Field, inputClass, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { kindLooks, utilityKinds } from '../names';
import { refresh } from './Library';
import { MapBoard, MapShape, placed, Throw } from './MapBoard';
import { spotAt } from './shapes';

type End = 'landing' | 'throwFrom';

/** Adding a video, or saying where one belongs. */
export function LineupSheet({
  maps,
  map: open,
  lineup,
  close,
}: {
  maps: LineupMap[];
  map: string;
  lineup: Lineup | undefined;
  close: () => void;
}) {
  const t = useText();
  const { server } = useServer();
  const list = useId();
  const [url, setUrl] = useState('');
  const [mapId, setMapId] = useState(lineup?.map ?? open);
  const [side, setSide] = useState<UtilitySide | undefined>(lineup?.side ?? undefined);
  const [kind, setKind] = useState<UtilityKind | undefined>(lineup?.kind ?? undefined);
  const [spots, setSpots] = useState<Record<End, string>>({
    landing: lineup?.landing ?? '',
    throwFrom: lineup?.throwFrom ?? '',
  });
  const [end, setEnd] = useState<End>('landing');
  const [missed, setMissed] = useState(false);
  const map = maps.find(({ id }) => id === mapId);
  const shape = (name: string) =>
    map?.positions.find((position) => position.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase())?.shape ??
    [];
  const path = { guildId: server.id };
  const save = useChange({
    refresh,
    send: () => {
      const body = {
        url: url.trim() || null,
        map: mapId,
        side: side ?? null,
        kind: kind ?? null,
        landing: spots.landing.trim(),
        throwFrom: spots.throwFrom.trim() || null,
      };
      return lineup
        ? saveLineup({ path: { ...path, id: lineup.id }, body, throwOnError: true })
        : addLineup({ path, body, throwOnError: true });
    },
    done: lineup ? 'Ln_Saved' : 'Ln_Added',
    after: close,
  });
  const pick = (point: ShapePoint) => {
    const found = spotAt(map?.positions ?? [], point);
    setMissed(!found);
    if (!found) return;
    setSpots({ ...spots, [end]: found.name });
    // The throw usually comes next.
    if (end === 'landing') setEnd('throwFrom');
  };
  const ready = (lineup || url.trim()) && side && kind && spots.landing.trim();
  const field = (name: End) => (
    <Field label={t(name === 'landing' ? 'Ln_Landing' : 'Ln_From')} hint={name === 'throwFrom' && t('Ln_Optional')}>
      <input
        value={spots[name]}
        list={list}
        maxLength={40}
        autoComplete="off"
        onFocus={() => setEnd(name)}
        onChange={(event) => setSpots({ ...spots, [name]: event.target.value })}
        className={inputClass}
      />
    </Field>
  );
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t(lineup ? (lineup.side ? 'Ln_EditTitle' : 'Ln_SortTitle') : 'Ln_AddTitle')}
      description={lineup ? undefined : t('Ln_AddBody')}
      footer={
        <div className="flex gap-2">
          <Button
            variant="primary"
            className="flex-1"
            busy={save.isPending}
            disabled={!ready}
            onClick={() => save.mutate()}
          >
            {t(lineup ? 'Plan_Save' : 'Ln_Add')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        {lineup ? (
          <a
            href={lineup.url}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-10 items-center justify-center rounded-control border border-border-strong font-medium hover:border-border-hover hover:bg-hover"
          >
            {t('Ln_OpenSite')}
          </a>
        ) : (
          <Field label={t('Ln_Link')} hint={t('Ln_LinkHint')}>
            <input
              type="url"
              value={url}
              maxLength={500}
              placeholder="https://"
              onChange={(event) => setUrl(event.target.value)}
              className={inputClass}
            />
          </Field>
        )}
        <Field label={t('Ph_Map')}>
          <select value={mapId} onChange={(event) => setMapId(event.target.value)} className={inputClass}>
            {maps.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <div>
          <p className="mb-1.5 text-small font-medium">{t('Ln_Side')}</p>
          <Segments
            fill
            label={t('Ln_Side')}
            value={side ?? ''}
            options={[
              { value: 't', label: 'T' },
              { value: 'ct', label: 'CT' },
            ]}
            onChange={(value) => setSide(value as UtilitySide)}
          />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-small font-medium">{t('Ln_Grenade')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {utilityKinds.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                onClick={() => setKind(value)}
                className="min-h-10 rounded-control border border-border-strong px-2 text-small font-medium transition-colors duration-120 hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset max-md:min-h-11"
              >
                {t(kindLooks[value][0])}
              </button>
            ))}
          </div>
        </fieldset>
        {field('landing')}
        {field('throwFrom')}
        <datalist id={list}>
          {map?.positions.map(({ name, label }) => (
            <option key={name} value={name}>
              {label}
            </option>
          ))}
        </datalist>
        {map?.imageUrl && (
          <div className="space-y-2">
            <Segments
              fill
              label={t('Ln_PickOnMap')}
              value={end}
              options={[
                { value: 'landing', label: t('Ln_Landing') },
                { value: 'throwFrom', label: t('Ln_From') },
              ]}
              onChange={setEnd}
            />
            <MapBoard
              map={map}
              onUp={pick}
              className="cursor-crosshair"
              over={map.positions
                .filter((position) => position.shape.length > 0)
                .map((position) => (
                  <span
                    key={position.name}
                    style={placed(position.shape)}
                    className={cn(
                      'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-[3px] bg-black/60 px-1 text-[0.625rem]/4 whitespace-nowrap text-white',
                    )}
                  >
                    {position.label}
                  </span>
                ))}
            >
              {map.positions.map((position) => (
                <MapShape key={position.name} points={position.shape} look="plain" />
              ))}
              <MapShape points={shape(spots.throwFrom)} look="from" />
              <MapShape points={shape(spots.landing)} look="chosen" />
              <Throw from={shape(spots.throwFrom)} to={shape(spots.landing)} />
            </MapBoard>
            <p role="status" className={cn('text-small', missed ? 'text-warn' : 'text-text-muted')}>
              {t(missed ? 'Ln_PickMissed' : 'Ln_PickHint')}
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
