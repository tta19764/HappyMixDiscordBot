import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Note } from '@/admin/parts';
import { createLineupChannel, type LineupChannelsPage, saveLineupChannels, scanLineupChannels } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button } from '@/components/ui';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { refresh } from './Library';

/** For administrators: which Discord channel holds the videos of which map. */
export function LineupChannels() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.lineupChannels)} skeleton="h-120">
      {(page) => (
        <div className="page-in grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <Channels key={JSON.stringify(page.maps)} page={page} />
          <Reading page={page} />
        </div>
      )}
    </Loaded>
  );
}

function Channels({ page }: { page: LineupChannelsPage }) {
  const t = useText();
  const { server, queries } = useServer();
  const { data } = useQuery(queries.lineups);
  const [maps, setMaps] = useState(page.maps);
  const path = { guildId: server.id };
  const changed = page.guessed || JSON.stringify(maps) !== JSON.stringify(page.maps);
  const save = useChange({
    refresh,
    send: () => saveLineupChannels({ path, body: { maps }, throwOnError: true }),
    done: 'Ln_ChannelsSaved',
  });
  const create = useChange<string>({
    refresh,
    send: (map) => createLineupChannel({ path: { ...path, map }, throwOnError: true }),
    done: 'Gf_PostChannelMade',
  });
  const nameOf = (id: string) => data?.maps.find((map) => map.id === id)?.name ?? id;
  return (
    <Block title={t('Ln_Channels')}>
      <p className="mb-4 max-w-prose text-text-muted">{t('Ln_ChannelsHelp')}</p>
      {page.guessed && <Note tone="warn">{t('Ln_Guessed')}</Note>}
      <ul className="my-4 space-y-3">
        {maps.map(({ map, channelId }) => (
          <li
            key={map}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[8rem_minmax(0,1fr)_auto]"
          >
            <span className="font-medium max-sm:col-span-2">{nameOf(map)}</span>
            <select
              aria-label={nameOf(map)}
              value={channelId ?? ''}
              onChange={(event) =>
                setMaps(maps.map((item) => (item.map === map ? { map, channelId: event.target.value || null } : item)))
              }
              className={inputClass}
            >
              <option value="">{t('Ln_NoChannel')}</option>
              {page.channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  #{channel.name}
                </option>
              ))}
            </select>
            <Button
              // Making one saves it at once, so other changes are saved first.
              busy={create.isPending}
              disabled={channelId !== null || changed}
              aria-label={t('Ln_CreateFor', nameOf(map))}
              onClick={() => create.mutate(map)}
            >
              <Icon name="plus" />
              {t('Ln_Create')}
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="primary" busy={save.isPending} disabled={!changed} onClick={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Block>
  );
}

function Reading({ page: { scan, maps, guessed } }: { page: LineupChannelsPage }) {
  const t = useText();
  const { server, format } = useServer();
  const start = useChange({
    refresh,
    send: () => scanLineupChannels({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Ln_ScanStarted',
  });
  const none = guessed || maps.every(({ channelId }) => channelId === null);
  return (
    <Block title={t('Ln_Scan')} aside={scan?.running && <Badge tone="info">{t('Ln_ScanRunning')}</Badge>}>
      <p className="mb-4 text-text-muted">{t(none ? 'Ln_ScanNeedsChannels' : 'Ln_ScanHelp')}</p>
      {scan && (
        <div className="mb-4 space-y-3">
          <p className="text-small text-text-subtle">{t('Ln_ScanAt', format.ago(scan.startedAt))}</p>
          <dl className="grid auto-rows-fr grid-cols-3 gap-2">
            {(
              [
                ['Ln_ScanLinks', scan.links],
                ['Ln_ScanNew', scan.added],
                ['Ln_ScanDead', scan.dead],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-control border border-border-strong px-3 py-2">
                <dt className="text-caption text-text-subtle">{t(label)}</dt>
                <dd className="text-heading font-semibold tabular-nums">{format.number(value)}</dd>
              </div>
            ))}
          </dl>
          {scan.error && <Note tone="warn">{scan.error}</Note>}
        </div>
      )}
      <Button className="w-full" busy={scan?.running || start.isPending} disabled={none} onClick={() => start.mutate()}>
        <Icon name="search" />
        {t('Ln_ScanStart')}
      </Button>
    </Block>
  );
}
