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
import { spotAt, spotNamed } from '@/features/lineups/shapes';
import { kindLooks, utilityKinds } from '@/features/names';
import { useChange } from '../../changes';
import { Select } from '../../pickers';
import { visit } from '../../pictures';
import { useServer, useText } from '../../server';
import { Button, Input, Segments, Sheet, Txt } from '../../ui';
import { parts } from './Lineups';
import { AllShapes, MapBoard, MapShape, Throw } from './MapBoard';

type End = 'landing' | 'throwFrom';

/** Adding a video, or saying where one belongs. */
export function LineupSheet({
  maps,
  map: open,
  lineup,
  landing,
  close,
}: {
  maps: LineupMap[];
  map: string;
  lineup: Lineup | undefined;
  /** Where a new one lands. */
  landing?: string | undefined;
  close: () => void;
}) {
  const t = useText();
  const { server } = useServer();
  const [url, setUrl] = useState('');
  const [mapId, setMapId] = useState(lineup?.map ?? open);
  const [side, setSide] = useState<UtilitySide | undefined>(lineup?.side ?? undefined);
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
  const known = (text: string) => spotNamed(positions, text);
  const shape = (text: string) => known(text)?.shape ?? [];
  const nameOf = (text: string) => known(text)?.name ?? text.trim();
  const path = { guildId: server.id };
  const save = useChange({
    parts,
    send: () => {
      const body = {
        url: url.trim() || null,
        map: mapId,
        side: side ?? null,
        kind: kind ?? null,
        landing: nameOf(spots.landing),
        throwFrom: nameOf(spots.throwFrom) || null,
      };
      return lineup
        ? saveLineup({ path: { ...path, id: lineup.id }, body, throwOnError: true })
        : addLineup({ path, body, throwOnError: true });
    },
    done: () => t(lineup ? 'Ln_Saved' : 'Ln_Added'),
    after: close,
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
  const ready = (lineup || url.trim()) && side && kind && spots.landing.trim();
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
    <Sheet open close={close} title={t(lineup ? (lineup.side ? 'Ln_EditTitle' : 'Ln_SortTitle') : 'Ln_AddTitle')}>
      {lineup ? (
        <Button icon="external" onPress={() => visit(lineup.url)}>
          {t('Ln_OpenSite')}
        </Button>
      ) : (
        <>
          <Txt tone="muted">{t('Ln_AddBody')}</Txt>
          <Input
            label={t('Ln_Link')}
            hint={t('Ln_LinkHint')}
            value={url}
            onChangeText={setUrl}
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
      <Button kind="primary" busy={save.isPending} disabled={!ready} onPress={() => save.mutate()}>
        {t(lineup ? 'Plan_Save' : 'Ln_Add')}
      </Button>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Sheet>
  );
}
