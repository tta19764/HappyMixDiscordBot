import { toast } from 'sonner';
import { type Fact, Facts } from '@/admin/parts';
import { type ParcelCard, removeParcel, restoreParcel } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { ActionMenu } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { nameOf, parcelParts, phaseTones, spaced, stepOf } from './parts';
import { Road } from './Road';

export function ParcelRow({
  parcel,
  savedPhone,
  onEdit,
}: {
  parcel: ParcelCard;
  savedPhone: string | null;
  onEdit: () => void;
}) {
  const t = useText();
  const { server, queries, format } = useServer();
  const path = { guildId: server.id, id: parcel.id };
  const name = spaced(nameOf(parcel));
  const remove = useChange({
    refresh: parcelParts,
    send: () => removeParcel({ path, throwOnError: true }),
    show: (_, set) =>
      set(queries.parcels, (all) => ({ ...all, parcels: all.parcels.filter(({ id }) => id !== parcel.id) })),
    done: () => t('Parcels_Removed', name),
    undo: () => () => restoreParcel({ path, throwOnError: true }),
  });
  const copy = () =>
    navigator.clipboard.writeText(parcel.number).then(
      () => toast.success(t('Parcels_Copied')),
      () => toast.error(t('Error_Save')),
    );
  const price = (amount: number | null) => amount !== null && format.price(amount, 'UAH');
  const received = parcel.phase === 'received';
  const known = parcel.phase !== 'notFound';
  const facts: Fact[] = [
    [t('Parcels_Point'), parcel.point ?? parcel.toCity],
    [
      t('Parcels_Expected'),
      !received && parcel.phase !== 'ready' && parcel.expectedAt && format.moment(parcel.expectedAt),
    ],
    [
      t('Parcels_PaidStorage'),
      parcel.phase === 'ready' && parcel.paidStorageFrom && format.dayMonth(noon(parcel.paidStorageFrom)),
    ],
    [t('Parcels_Goods'), price(parcel.goodsCost)],
    [
      t('Parcels_Delivery'),
      parcel.deliveryCost !== null &&
        `${price(parcel.deliveryCost)}${parcel.receiverPays === false ? ` · ${t('Parcels_DeliveryBySender')}` : ''}`,
    ],
    [t('Parcels_Contents'), parcel.label !== null && parcel.contents],
    [t('Parcels_Weight'), parcel.weight !== null && t('Parcels_Kg', format.number(parcel.weight, 2))],
    [t('Parcels_Sent'), parcel.sentAt && format.dayMonth(parcel.sentAt)],
    [t('Parcels_ReceivedAt'), received && format.moment(parcel.receivedAt ?? parcel.changedAt)],
  ];
  return (
    <li>
      <Card className={cn('p-4 md:p-5', parcel.phase === 'ready' && 'border-mint')}>
        <article aria-label={name}>
          <header className="flex items-start gap-3">
            <span className="min-w-0 flex-1">
              <h2 className="text-heading font-semibold wrap-anywhere">{name}</h2>
              <p className="flex flex-wrap gap-x-2 text-small text-text-subtle">
                <a href={parcel.url} target="_blank" rel="noreferrer" className="tabular-nums hover:underline">
                  {spaced(parcel.number)}
                </a>
                {parcel.byKey && <span>{t('Parcels_ByKey')}</span>}
              </p>
            </span>
            <Badge tone={phaseTones[parcel.phase]}>{t(`Parcels_Phase_${parcel.phase}`)}</Badge>
            <ActionMenu
              trigger={
                <IconButton label={t('Parcels_Actions', name)} className="-mt-1 border-transparent">
                  <Icon name="more" />
                </IconButton>
              }
              actions={[
                { label: t('Parcels_Change'), icon: 'pencil', onSelect: onEdit },
                { label: t('Parcels_Copy'), icon: 'copy', onSelect: () => void copy() },
                {
                  label: t('Parcels_Open'),
                  icon: 'external',
                  onSelect: () => void window.open(parcel.url, '_blank', 'noopener,noreferrer'),
                },
                { label: t('Parcels_Remove'), icon: 'bin', onSelect: () => remove.mutate(), danger: true },
              ]}
            />
          </header>
          {stepOf[parcel.phase] >= 0 && <Steps step={stepOf[parcel.phase]} />}
          {parcel.statusText && (
            <p lang="uk" className="mt-3 wrap-anywhere text-text-muted">
              {parcel.statusText}
            </p>
          )}
          {known && (
            <div className="mt-4">
              <Facts facts={facts} />
            </div>
          )}
          {known && !received && !parcel.hasDetails && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-control bg-surface-2 p-3 text-small">
              <p className="min-w-0 flex-1 basis-56 text-text-muted">
                {t(savedPhone || parcel.hasOwnPhone ? 'Parcels_WrongPhone' : 'Parcels_MissingDetails')}
              </p>
              <Button onClick={onEdit}>{t('Parcels_AddPhone')}</Button>
            </div>
          )}
          {known && <Road parcel={parcel} />}
          <p className="mt-3 flex flex-wrap items-center gap-2 text-caption text-text-subtle">
            {parcel.paid && <Badge tone="good">{t('Parcels_Paid')}</Badge>}
            {parcel.checkedAt ? t('Parcels_CheckedAgo', format.ago(parcel.checkedAt)) : t('Parcels_NotChecked')}
          </p>
        </article>
      </Card>
    </li>
  );
}

const steps = ['Parcels_Step_created', 'Parcels_Step_moving', 'Parcels_Step_ready', 'Parcels_Step_received'] as const;

function Steps({ step }: { step: number }) {
  const t = useText();
  return (
    <ol className="mt-4 grid grid-cols-4 gap-1.5">
      {steps.map((label, index) => (
        <li key={label} aria-current={index === step ? 'step' : undefined} className="min-w-0">
          <span
            aria-hidden="true"
            className={cn('block h-1.5 rounded-full', index <= step ? 'bg-mint-fill' : 'bg-surface-2')}
          />
          <span
            className={cn(
              'mt-1 block text-caption',
              index === step ? 'font-medium text-text' : 'text-text-subtle max-sm:sr-only',
            )}
          >
            {t(label)}
          </span>
        </li>
      ))}
    </ol>
  );
}
