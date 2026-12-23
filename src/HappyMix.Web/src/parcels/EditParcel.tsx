import { type FormEvent, useState } from 'react';
import { type ParcelCard, renameParcel, saveParcelPhone } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { parcelParts, spaced } from './parts';

/** The name of a parcel and the phone on it. */
export function EditParcel({ parcel, phone, close }: { parcel: ParcelCard; phone: string | null; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [label, setLabel] = useState(parcel.label ?? '');
  const [own, setOwn] = useState('');
  const path = { guildId: server.id, id: parcel.id };
  const save = useChange<{ forget: boolean }>({
    refresh: parcelParts,
    send: async ({ forget }) => {
      if (label.trim() !== (parcel.label ?? ''))
        await renameParcel({ path, body: { label: label || null }, throwOnError: true });
      if (forget || own.trim())
        await saveParcelPhone({ path, body: { phone: forget ? null : own }, throwOnError: true });
    },
    done: 'Parcels_Changed',
    after: close,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ forget: false });
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t('Parcels_Change')}
      description={spaced(parcel.number)}
      footer={
        <div className="flex gap-2">
          <Button type="submit" form="parcel" variant="primary" className="flex-1" busy={save.isPending}>
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="parcel" onSubmit={submit} className="space-y-4">
        <Field label={t('Parcels_Label')}>
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={60}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <Field
          label={t('Parcels_ParcelPhone')}
          hint={
            parcel.hasOwnPhone
              ? t('Parcels_OwnPhoneNow')
              : phone
                ? t('Parcels_ParcelPhoneSaved', phone)
                : t('Parcels_ParcelPhoneWhy')
          }
        >
          <input
            type="tel"
            value={own}
            onChange={(event) => setOwn(event.target.value)}
            maxLength={30}
            autoComplete="off"
            placeholder="050 123 45 67"
            className={inputClass}
          />
        </Field>
        {parcel.hasOwnPhone && (
          <Button onClick={() => save.mutate({ forget: true })} disabled={save.isPending}>
            {t('Parcels_ForgetPhone')}
          </Button>
        )}
      </form>
    </Sheet>
  );
}
