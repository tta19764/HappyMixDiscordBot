import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import { checkParcels, type ParcelCard, type ParcelList } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, LinkButton } from '@/components/ui';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Empty, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { AddParcel } from './AddParcel';
import { DetailsTab } from './DetailsTab';
import { EditParcel } from './EditParcel';
import { MessagesTab } from './MessagesTab';
import { ParcelRow } from './ParcelRow';
import { byUrgency, parcelParts } from './parts';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Parcels_OnTheWay'],
  ['history', 'Parcels_History'],
  ['details', 'Parcels_Details'],
  ['messages', 'Parcels_Messages'],
];

/** One's own Nova Poshta parcels. */
export function ParcelsPage({ tab }: { tab?: string }) {
  const t = useText();
  const { queries } = useServer();
  const parcels = useQuery(queries.parcels);
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  const received = parcels.data?.parcels.filter((parcel) => parcel.phase === 'received').length;
  return (
    <>
      <PageHead title={t('Parcels_Title')} lead={t('Parcels_Lead')} />
      <Tabs
        label={t('Parcels_Title')}
        page="parcels"
        open={open}
        items={tabs.map(([key, label]) => ({
          key,
          label: t(label),
          count:
            received === undefined
              ? undefined
              : key === undefined
                ? (parcels.data?.parcels.length ?? 0) - received
                : key === 'history'
                  ? received
                  : undefined,
        }))}
      />
      <Loaded query={parcels} skeleton="h-120">
        {(list) =>
          open === 'details' ? (
            <DetailsTab list={list} />
          ) : open === 'messages' ? (
            <MessagesTab list={list} />
          ) : (
            <List key={open} list={list} history={open === 'history'} />
          )
        }
      </Loaded>
    </>
  );
}

function List({ list, history }: { list: ParcelList; history: boolean }) {
  const t = useText();
  const { server, format } = useServer();
  const [editing, setEditing] = useState<ParcelCard>();
  const check = useChange({
    refresh: parcelParts,
    send: () => checkParcels({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Parcels_Checked',
  });
  const shown = list.parcels.filter((parcel) => (parcel.phase === 'received') === history).sort(byUrgency);
  return (
    <div className="space-y-5">
      {!history && <AddParcel phone={list.phone} />}
      {shown.length === 0 ? (
        <Empty
          title={t(history ? 'Parcels_HistoryEmpty' : 'Parcels_Empty')}
          body={t(history ? 'Parcels_HistoryBody' : 'Parcels_EmptyBody')}
        >
          {!history && !list.key && (
            <LinkButton href={`/app/servers/${server.id}/parcels/details`}>
              <Icon name="search" />
              {t('Parcels_FindMine')}
            </LinkButton>
          )}
        </Empty>
      ) : (
        <>
          {!history && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 text-small text-text-subtle">
                {t('Parcels_Every', format.amount(list.everyMinutes))}
              </p>
              <Button busy={check.isPending} onClick={() => check.mutate()}>
                <Icon name="refresh" />
                {t('Parcels_Check')}
              </Button>
            </div>
          )}
          <ul className="grid items-start gap-4 xl:grid-cols-2">
            {shown.map((parcel) => (
              <ParcelRow key={parcel.id} parcel={parcel} savedPhone={list.phone} onEdit={() => setEditing(parcel)} />
            ))}
          </ul>
        </>
      )}
      {editing && (
        <EditParcel key={editing.id} parcel={editing} phone={list.phone} close={() => setEditing(undefined)} />
      )}
    </div>
  );
}
