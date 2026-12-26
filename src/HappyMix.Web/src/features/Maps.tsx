import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { PhasmoMap } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { furnish } from './furniture';
import { MapPage } from './MapPage';
import { mapSizes } from './names';
import { draw, findMaps, mainFloor } from './plan';
import { bySize, kindOf, roomKindList, roomKinds, sizeLook } from './rooms';
import { ink, Legend, MapFacts, MapTags, SizeBars } from './Signs';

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
      <Legend kinds={roomKindList} stairs="both" />
      {found.length === 0 ? (
        <Empty title={t('Ph_NoMaps')} />
      ) : (
        bySize(found).map(({ size: own, maps: group }) => (
          <section key={own} aria-labelledby={`maps-${own}`} className="space-y-3 pt-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 id={`maps-${own}`} className="flex items-baseline gap-2.5 text-heading font-semibold">
                <SizeBars size={own} />
                {t(sizeLook(own).title)}
              </h2>
              <p className="text-small text-text-muted">
                {t(size && size !== own ? 'Ph_SmallerPart' : sizeLook(own).hint)}
              </p>
            </div>
            <ul className="grid gap-4 sm:auto-rows-fr sm:grid-cols-2 xl:grid-cols-3">
              {group.map((map) => (
                <li key={map.id} className="flex min-w-0">
                  <MapCard map={map} />
                </li>
              ))}
            </ul>
          </section>
        ))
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
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <h3 className="font-semibold">{map.name}</h3>
        <MapTags map={map} layout={full} />
        <MapFacts layout={full} />
        {(map.unlockLevel > 0 || map.layouts.length > 1) && (
          <p className="mt-auto text-small text-text-subtle">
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

/** The largest floor without names, to know the map by its shape and its kinds of rooms. */
function Thumb({ map }: { map: PhasmoMap }) {
  const full = map.layouts[0];
  const floor = full && mainFloor(map, full);
  if (!floor) return null;
  const { view, rooms, stairs, walls } = draw(floor);
  return (
    <svg
      aria-hidden="true"
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      className="h-48 w-full border-b border-border bg-sunken p-3"
    >
      {rooms.map(({ name, path, inside }) => (
        <g key={name} className={ink(roomKinds[kindOf(name)].color)}>
          <path
            d={path}
            vectorEffect="non-scaling-stroke"
            fillOpacity={0.3}
            className="fill-current stroke-border-hover stroke-1"
          />
          <path
            d={furnish(name, inside)}
            vectorEffect="non-scaling-stroke"
            strokeOpacity={0.6}
            className="fill-none stroke-current stroke-[0.75]"
          />
        </g>
      ))}
      {stairs.map(({ path, steps }) => (
        <g key={path} className="text-text">
          <path d={path} fillOpacity={0.16} className="fill-current" />
          <path
            d={path + steps}
            vectorEffect="non-scaling-stroke"
            strokeOpacity={0.7}
            className="fill-none stroke-current stroke-[0.75]"
          />
        </g>
      ))}
      <path
        d={walls}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        className="fill-none stroke-text-muted stroke-2"
      />
    </svg>
  );
}
