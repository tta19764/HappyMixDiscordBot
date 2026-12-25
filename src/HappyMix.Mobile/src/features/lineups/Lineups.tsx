import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import type { LineupsPage } from '@/api/generated';
import { Select } from '../../pickers';
import { useServer, useText } from '../../server';
import { Loaded } from '../../ui';
import { Library } from './Library';
import { Spots } from './Spots';

export const parts = [['lineups']];

interface Props {
  view: 'lineups' | 'positions';
  /** The chosen map, which both views share. */
  map: string | undefined;
  onMap: (id: string) => void;
  onSpots: () => void;
}

/** The server's grenade videos on a map, or the names and shapes of the map's spots. */
export function Lineups(props: Props) {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.lineups)}>{(page) => <Chosen page={page} {...props} />}</Loaded>;
}

function Chosen({ page, view, map: wanted, onMap, onSpots }: Props & { page: LineupsPage }) {
  const t = useText();
  const counts = new Map<string, number>();
  for (const { map, side } of page.lineups) if (side) counts.set(map, (counts.get(map) ?? 0) + 1);
  const most = page.maps.toSorted((one, other) => (counts.get(other.id) ?? 0) - (counts.get(one.id) ?? 0))[0];
  const map = page.maps.find(({ id }) => id === wanted) ?? most;
  if (!map) return null;
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Ph_Map')}
          value={map.id}
          onChange={onMap}
          options={page.maps.map(({ id, name, inPool }) => ({
            value: id,
            group: t(inPool ? 'Ln_Pool' : 'Ln_OtherMaps'),
            label: view === 'lineups' && counts.get(id) ? `${name} (${counts.get(id)})` : name,
          }))}
        />
      </View>
      {view === 'lineups' ? (
        <Library
          key={map.id}
          page={page}
          map={map}
          onSpots={() => {
            onMap(map.id);
            onSpots();
          }}
        />
      ) : (
        <Spots key={map.id} map={map} lineups={page.lineups} />
      )}
    </>
  );
}
