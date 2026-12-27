import { useState } from 'react';
import { View } from 'react-native';
import {
  addLineup,
  type Lineup,
  type LineupMap,
  type ShapePoint,
  saveLineup,
  type UtilityKind,
  type UtilitySide,
} from '@/api/generated';
import { clock, inVideo, secondsOf, spotAt, spotNamed } from '@/features/lineups/shapes';
import { kindLooks, utilityKinds } from '@/features/names';
import { useChange } from '../../changes';
import { Select } from '../../pickers';
import { visit } from '../../pictures';
import { useServer, useText } from '../../server';
import { Button, Input, Segments, Sheet, Txt } from '../../ui';
import { type InVideo, InVideoList } from './InVideoList';
import { parts } from './Lineups';
import { AllShapes, MapBoard, MapShape, Throw } from './MapBoard';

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
  const source = lineup ?? from;
  const changing = made.length === 0 ? lineup : undefined;
  const others = source ? inVideo(lineups, source).filter(({ id }) => id !== changing?.id) : made;
  const known = (text: string) => spotNamed(positions, text);
  const shape = (text: string) => known(text)?.shape ?? [];
  const nameOf = (text: string) => known(text)?.name ?? text.trim();
  const path = { guildId: server.id };
  const save = useChange<'close' | 'next'>({
    parts,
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
    done: () => t(changing ? 'Ln_Saved' : 'Ln_Added'),
    after: (then) => {
      if (then === 'close') return close();
      const { landing, throwFrom } = spots;
      const added = { map: mapId, side: side ?? null, kind: kind ?? null, startsAt: startsAt ?? null };
      setMade([...made, { ...added, landing: nameOf(landing), throwFrom: nameOf(throwFrom) || null }]);
      setKind(undefined);
      setSpots({ landing: '', throwFrom: '' });
      setStarts('');
      setEnd('landing');
    },
  });
  const choose = (name: string) => {
    setSpots({ ...spots, [end]: name });
    // The throw usually comes next.
    if (end === 'landing') setEnd('throwFrom');
  };
  const pick = (point: ShapePoint) => {
    const found = spotAt(positions, point);
    setMissed(!found);
    if (found) choose(found.label);
  };
  const ready = (source || url.trim()) && side && kind && spots.landing.trim() && startsAt !== undefined;
  const field = (name: End) => {
    const text = spots[name].trim().toLocaleLowerCase();
    const similar =
      end === name && text && !known(text)
        ? positions
            .filter((position) =>
              [position.name, position.label].some((item) => item.toLocaleLowerCase().includes(text)),
            )
            .slice(0, 6)
        : [];
    return (
      <>
        <Input
          label={t(name === 'landing' ? 'Ln_Landing' : 'Ln_From')}
          hint={name === 'throwFrom' ? t('Ln_Optional') : undefined}
          value={spots[name]}
          maxLength={40}
          onFocus={() => setEnd(name)}
          onChangeText={(value) => setSpots({ ...spots, [name]: value })}
        />
        {similar.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {similar.map((position) => (
              <Button key={position.name} onPress={() => choose(position.label)}>
                {position.label}
              </Button>
            ))}
          </View>
        )}
      </>
    );
  };
  return (
    <Sheet
      open
      close={close}
      step={made.length}
      title={t(
        changing
          ? changing.side
            ? 'Ln_EditTitle'
            : 'Ln_SortTitle'
          : source || made.length > 0
            ? 'Ln_AnotherTitle'
            : 'Ln_AddTitle',
      )}
    >
      {others.length > 0 && <InVideoList maps={maps} lineups={others} />}
      {source ? (
        <Button icon="external" onPress={() => visit(source.url)}>
          {t('Ln_OpenSite')}
        </Button>
      ) : (
        <>
          {made.length === 0 && <Txt tone="muted">{t('Ln_AddBody')}</Txt>}
          <Input
            label={t('Ln_Link')}
            hint={t('Ln_LinkHint')}
            value={url}
            onChangeText={setUrl}
            editable={made.length === 0}
            maxLength={500}
            inputMode="url"
            autoCapitalize="none"
            placeholder="https://"
          />
        </>
      )}
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Ph_Map')}
          value={mapId}
          onChange={setMapId}
          options={maps.map(({ id, name }) => ({ value: id, label: name }))}
        />
      </View>
      <Txt size="small" bold>
        {t('Ln_Side')}
      </Txt>
      <Segments
        value={side}
        options={[
          { value: 't', label: 'T' },
          { value: 'ct', label: 'CT' },
        ]}
        onChange={setSide}
      />
      <Txt size="small" bold>
        {t('Ln_Grenade')}
      </Txt>
      <Segments
        value={kind}
        options={utilityKinds.map((value) => ({ value, label: t(kindLooks[value][0]) }))}
        onChange={setKind}
      />
      {field('landing')}
      {field('throwFrom')}
      <Input
        label={t('Ln_StartsAt')}
        hint={`${t('Ln_Optional')}. ${t('Ln_StartsHint')}`}
        value={starts}
        maxLength={5}
        inputMode="decimal"
        onChangeText={setStarts}
      />
      {map?.imageUrl && (
        <>
          <Txt size="small" bold>
            {t('Ln_PickOnMap')}
          </Txt>
          <Segments
            value={end}
            options={[
              { value: 'landing', label: t('Ln_Landing') },
              { value: 'throwFrom', label: t('Ln_From') },
            ]}
            onChange={setEnd}
          />
          <MapBoard map={map} onPress={pick} named={positions} chosen={known(spots[end])?.name}>
            <AllShapes positions={positions} look={() => 'plain'} />
            <MapShape points={shape(spots.throwFrom)} look="from" />
            <MapShape points={shape(spots.landing)} look="chosen" />
            <Throw from={shape(spots.throwFrom)} to={shape(spots.landing)} />
          </MapBoard>
          <Txt size="small" tone={missed ? 'warn' : 'muted'}>
            {t(missed ? 'Ln_PickMissed' : 'Ln_PickHint')}
          </Txt>
        </>
      )}
      <Button
        kind="primary"
        busy={save.isPending && save.variables === 'close'}
        disabled={!ready || save.isPending}
        onPress={() => save.mutate('close')}
      >
        {t(changing ? 'Plan_Save' : 'Ln_Add')}
      </Button>
      <Button
        busy={save.isPending && save.variables === 'next'}
        disabled={!ready || save.isPending}
        onPress={() => save.mutate('next')}
      >
        {t('Ln_SaveMore')}
      </Button>
      <Button onPress={close}>{t(made.length > 0 ? 'Close' : 'Cancel')}</Button>
    </Sheet>
  );
}
