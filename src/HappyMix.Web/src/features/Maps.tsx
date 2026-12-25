import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { PhasmoMap } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { MapPage } from './MapPage';
import { mapSizes } from './names';
import { draw, findMaps, mainFloor } from './plan';

/** Every map to look for, or one of them with its plan. */
export function Maps({ map: id, part }: { map: string | undefined; part: string | undefined }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.phasmoMaps)} skeleton="h-120">
      {(maps) => {
        const map = maps.find((item) => item.id === id);
        return map ? <MapPage key={map.id} map={map} part={part} /> : <List maps={maps} />;
      }}
    </Loaded>
  );
}

function List({ maps }: { maps: PhasmoMap[] }) {
  const t = useText();
  const [text, setText] = useState('');
  const [size, setSize] = useState('');
  const found = findMaps(maps, text, size);
  return (
    <div className="page-in space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label={t('Ph_MapSearch')}
          placeholder={t('Ph_MapSearch')}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={cn(inputClass, 'sm:max-w-96')}
        />
        <Segments
          label={t('Ph_Size')}
          value={size}
          onChange={setSize}
          options={[
            { value: '', label: t('Ph_AnySize') },
            ...Object.entries(mapSizes).map(([value, label]) => ({ value, label: t(label) })),
          ]}
        />
      </div>
      {found.length === 0 ? (
        <Empty title={t('Ph_NoMaps')} />
      ) : (
        <ul className="grid gap-4 sm:auto-rows-fr sm:grid-cols-2 xl:grid-cols-3">
          {found.map((map) => (
            <li key={map.id} className="flex min-w-0">
              <MapCard map={map} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MapCard({ map }: { map: PhasmoMap }) {
  const t = useText();
  const { server } = useServer();
  const full = map.layouts[0];
  if (!full) return null;
  return (
    <AppLink
      href={`/app/servers/${server.id}/games/phasmophobia/maps?map=${map.id}`}
      className="flex w-full min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface transition-colors duration-120 hover:border-border-hover"
    >
      <Thumb map={map} />
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1 font-semibold">{map.name}</h2>
          <Badge>{t(mapSizes[full.size] ?? 'Ph_Size')}</Badge>
        </div>
        <p className="text-small text-text-muted">
          {t('Ph_Rooms')}: {full.roomCount} · {t('Ph_Floors')}: {full.floors} · {t('Ph_Hiding')}: {full.hiding.length}
        </p>
        {(map.unlockLevel > 0 || map.layouts.length > 1) && (
          <p className="text-small text-text-subtle">
            {[
              map.unlockLevel > 0 && t('Ph_UnlockLevel', map.unlockLevel),
              map.layouts.length > 1 && t('Ph_Restricted', map.layouts.length - 1),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
    </AppLink>
  );
}

/** The largest floor without names, to know the map by its shape. */
function Thumb({ map }: { map: PhasmoMap }) {
  const full = map.layouts[0];
  const floor = full && mainFloor(map, full);
  if (!floor) return null;
  const { view, rooms } = draw(floor);
  return (
    <svg
      aria-hidden="true"
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      className="h-40 w-full border-b border-border bg-sunken p-4"
    >
      {rooms.map(({ name, path }) => (
        <path
          key={name}
          d={path}
          vectorEffect="non-scaling-stroke"
          className="fill-surface-2 stroke-border-hover stroke-1"
        />
      ))}
    </svg>
  );
}
