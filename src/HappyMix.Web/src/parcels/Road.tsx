import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type Fact, Facts } from '@/admin/parts';
import type { ParcelCard, ParcelStop } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';

const minute = 60_000;

/** Every step of the way, newest first like in the Nova Poshta app; asked for only when it is opened. */
export function Road({ parcel }: { parcel: ParcelCard }) {
  const t = useText();
  const { queries, format } = useServer();
  const [open, setOpen] = useState(false);
  const { data: road, error } = useQuery({ ...queries.parcelRoad(parcel.id), enabled: open });
  const old = road?.askedAt && Date.now() - new Date(road.askedAt).getTime() > 5 * minute;
  const facts: Fact[] = [
    [t('Parcels_Size'), road?.size && t('Parcels_Cm', road.size)],
    [t('Parcels_VolumeWeight'), road?.volumeWeight != null && t('Parcels_Kg', format.number(road.volumeWeight, 2))],
  ];
  return (
    <details className="group mt-3 border-t border-border pt-1" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-medium text-small">
        <span className="flex-1">{t('Parcels_Road')}</span>
        <Icon
          name="chevron"
          className="size-4 opacity-60 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-180"
        />
      </summary>
      <div className="space-y-4 pt-2 pb-1">
        {road ? (
          road.stops.length === 0 ? (
            <p className="text-small text-text-muted">{t('Parcels_RoadNone')}</p>
          ) : (
            <>
              {old && road.askedAt && (
                <p className="text-small text-text-muted">{t('Parcels_RoadOld', format.ago(road.askedAt))}</p>
              )}
              <ol lang={road.language}>
                {road.stops.toReversed().map((stop, index, all) => (
                  <Stop
                    key={`${stop.at} ${stop.name}`}
                    stop={stop}
                    goal={index === 0}
                    last={index === all.length - 1}
                  />
                ))}
              </ol>
              <Facts facts={facts} />
            </>
          )
        ) : error ? (
          <p role="alert" className="text-small text-text-muted">
            {error.message}
          </p>
        ) : (
          <Skeleton className="h-40" />
        )}
      </div>
    </details>
  );
}

function Stop({ stop, goal, last }: { stop: ParcelStop; goal: boolean; last: boolean }) {
  const t = useText();
  const { format } = useServer();
  const now = stop.when === 'now';
  const next = stop.when === 'next';
  return (
    <li aria-current={now ? 'step' : undefined} className="flex gap-3">
      <span aria-hidden="true" className="flex w-6 shrink-0 flex-col items-center">
        <span
          className={cn(
            'grid size-6 shrink-0 place-items-center rounded-full border',
            now
              ? 'border-mint-fill bg-mint-fill text-mint-ink'
              : next
                ? 'border-border-strong text-text-subtle'
                : 'border-mint-fill text-mint',
          )}
        >
          {now ? (
            <Icon name="truck" className="size-4" />
          ) : next ? (
            goal && <Icon name="flag" className="size-3.5" />
          ) : (
            <Icon name="check" className="size-3.5" />
          )}
        </span>
        {!last && (
          <span
            className={cn(
              'min-h-4 flex-1 border-l-2',
              next ? 'border-dotted border-border-strong' : 'border-mint-fill',
            )}
          />
        )}
      </span>
      <span className={cn('flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-small', !last && 'pb-4')}>
        <span className="min-w-0 flex-1 basis-40">
          <span className={cn('block wrap-anywhere', now && 'font-semibold', next && !goal && 'text-text-muted')}>
            {(now || next) && <span className="sr-only">{`${t(now ? 'Parcels_RoadNow' : 'Parcels_RoadNext')}: `}</span>}
            {stop.name}
          </span>
          {stop.place && <span className="block text-text-subtle">{stop.place}</span>}
        </span>
        {stop.at && (
          <time dateTime={stop.at} className={cn('tabular-nums', now ? 'text-text' : 'text-text-subtle')}>
            {stop.hasTime ? format.moment(stop.at) : format.dayMonth(stop.at)}
          </time>
        )}
      </span>
    </li>
  );
}
