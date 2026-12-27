import { useId, useRef, useState } from 'react';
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
import { kindLooks, utilityKinds, zoneLooks } from '../names';
import { type InVideo, InVideoList } from './InVideoList';
import { refresh } from './Library';
import { AllShapes, MapBoard, MapShape, Throw } from './MapBoard';
import { byZone, clock, inVideo, secondsOf, spotAt, spotNamed } from './shapes';

type End = 'landing' | 'throwFrom';

/** Adding a video, saying where one belongs, or adding more lineups of the same video. */
export function LineupSheet({
  maps,
  lineups,
  map: open,
  lineup,
  from,
  landing,
  close,
}: {
  maps: LineupMap[];
  lineups: Lineup[];
  map: string;
  lineup: Lineup | undefined;
  /** A lineup whose video gets another one. */
  from: Lineup | undefined;
  /** Where a new one lands. */
  landing?: string | undefined;
  close: () => void;
}) {
  const t = useText();
  const { server } = useServer();
  const list = useId();
  const [url, setUrl] = useState('');
  const [mapId, setMapId] = useState((lineup ?? from)?.map ?? open);
  const [side, setSide] = useState<UtilitySide | undefined>((lineup ?? from)?.side ?? undefined);
  const [kind, setKind] = useState<UtilityKind | undefined>(lineup?.kind ?? undefined);
  const map = maps.find(({ id }) => id === mapId);
  const positions = map?.positions ?? [];
  /** What people read and write; the English name is saved. */
  const label = (name: string | null | undefined) => (name ? (spotNamed(positions, name)?.label ?? name) : '');
  const [spots, setSpots] = useState<Record<End, string>>({
    landing: label(lineup?.landing ?? landing),
    throwFrom: label(lineup?.throwFrom),
  });
  const [end, setEnd] = useState<End>('landing');
  const [missed, setMissed] = useState(false);
  const [starts, setStarts] = useState(lineup?.startsAt == null ? '' : clock(lineup.startsAt));
  /** Undefined when it isn't a time. */
  const startsAt = secondsOf(starts);
  /** What was saved here before going on with the next one of the video. */
  const [made, setMade] = useState<InVideo[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const source = lineup ?? from;
  const changing = made.length === 0 ? lineup : undefined;
  const others = source ? inVideo(lineups, source).filter(({ id }) => id !== changing?.id) : made;
  const shape = (text: string) => spotNamed(positions, text)?.shape ?? [];
  const nameOf = (text: string) => spotNamed(positions, text)?.name ?? text.trim();
  const path = { guildId: server.id };
  const save = useChange<'close' | 'next'>({
    refresh,
    send: () => {
      const body = {
        url: url.trim() || null,
        with: source?.id ?? null,
        map: mapId,
        side: side ?? null,
        kind: kind ?? null,
        landing: nameOf(spots.landing),
        throwFrom: nameOf(spots.throwFrom) || null,
        startsAt: startsAt ?? null,
      };
      return changing
        ? saveLineup({ path: { ...path, id: changing.id }, body, throwOnError: true })
        : addLineup({ path, body, throwOnError: true });
    },
    done: changing ? 'Ln_Saved' : 'Ln_Added',
    after: (then) => {
      if (then === 'close') return close();
      const { landing, throwFrom } = spots;
      const added = { map: mapId, side: side ?? null, kind: kind ?? null, startsAt: startsAt ?? null };
      setMade([...made, { ...added, landing: nameOf(landing), throwFrom: nameOf(throwFrom) || null }]);
      setKind(undefined);
      setSpots({ landing: '', throwFrom: '' });
      setStarts('');
      setEnd('landing');
      top.current?.scrollIntoView();
    },
  });
  const pick = (point: ShapePoint) => {
    const found = spotAt(positions, point);
    setMissed(!found);
    if (!found) return;
    setSpots({ ...spots, [end]: found.label });
    // The throw usually comes next.
    if (end === 'landing') setEnd('throwFrom');
  };
  const ready = (source || url.trim()) && side && kind && spots.landing.trim() && startsAt !== undefined;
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
      title={t(
        changing
          ? changing.side
            ? 'Ln_EditTitle'
            : 'Ln_SortTitle'
          : source || made.length > 0
            ? 'Ln_AnotherTitle'
            : 'Ln_AddTitle',
      )}
      description={source || made.length > 0 ? undefined : t('Ln_AddBody')}
      footer={
        <div className="space-y-2">
          <div className="flex gap-2">
            <Button
              variant="primary"
              className="flex-1"
              busy={save.isPending && save.variables === 'close'}
              disabled={!ready || save.isPending}
              onClick={() => save.mutate('close')}
            >
              {t(changing ? 'Plan_Save' : 'Ln_Add')}
            </Button>
            <Button onClick={close}>{t(made.length > 0 ? 'Close' : 'Cancel')}</Button>
          </div>
          <Button
            className="w-full"
            busy={save.isPending && save.variables === 'next'}
            disabled={!ready || save.isPending}
            onClick={() => save.mutate('next')}
          >
            {t('Ln_SaveMore')}
          </Button>
        </div>
      }
    >
      <div ref={top} className="space-y-4">
        {others.length > 0 && <InVideoList maps={maps} lineups={others} />}
        {source ? (
          <a
            href={source.url}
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
              readOnly={made.length > 0}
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
        <Field
          label={t('Ln_StartsAt')}
          hint={
            <span role="status" className={cn(startsAt === undefined && 'text-warn')}>
              {`${t('Ln_Optional')}. ${t('Ln_StartsHint')}`}
            </span>
          }
        >
          <input
            value={starts}
            inputMode="decimal"
            maxLength={5}
            autoComplete="off"
            onChange={(event) => setStarts(event.target.value)}
            className={inputClass}
          />
        </Field>
        <datalist id={list}>
          {byZone(positions).map(({ zone, positions: here }) =>
            here.map((position) => (
              <option key={position.name} value={position.label}>
                {zone ? t(zoneLooks[zone][0]) : undefined}
              </option>
            )),
          )}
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
            <MapBoard map={map} onPress={pick} named={positions} chosen={spotNamed(positions, spots[end])?.name}>
              <AllShapes positions={positions} look={() => 'plain'} />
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
