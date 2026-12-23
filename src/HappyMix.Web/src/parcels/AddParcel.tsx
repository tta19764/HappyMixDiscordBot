import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { addParcel } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { nameOf, parcelParts, spaced } from './parts';

export function AddParcel({ phone }: { phone: string | null }) {
  const t = useText();
  const { server } = useServer();
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('');
  const [own, setOwn] = useState('');
  const add = useChange({
    refresh: parcelParts,
    send: async () => {
      const { data } = await addParcel({
        path: { guildId: server.id },
        body: { number, label: label || null, phone: own || null },
        throwOnError: true,
      });
      if (data.phase === 'notFound') toast.info(t('Parcels_AddedUnknown'));
      else toast.success(t('Parcels_Added', spaced(nameOf(data))));
    },
    after: () => {
      setNumber('');
      setLabel('');
      setOwn('');
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (number.trim()) add.mutate();
  };
  return (
    <Block title={t('Parcels_Add')}>
      <p className="-mt-1 mb-3 max-w-prose text-text-muted">{t('Parcels_AddLead')}</p>
      <form onSubmit={submit} className="grid items-start gap-3 lg:grid-cols-[1.2fr_1fr_1fr_auto]">
        <Field label={t('Parcels_Number')}>
          <input
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            maxLength={60}
            autoComplete="off"
            placeholder="20 4500 0000 0000"
            className={inputClass}
          />
        </Field>
        <Field label={t('Parcels_Label')}>
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={60}
            autoComplete="off"
            placeholder={t('Parcels_LabelExample')}
            className={inputClass}
          />
        </Field>
        <Field
          label={t('Parcels_ParcelPhone')}
          hint={phone ? t('Parcels_ParcelPhoneSaved', phone) : t('Parcels_ParcelPhoneWhy')}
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
        <Button
          type="submit"
          variant="primary"
          className="min-h-10 lg:mt-6.5"
          busy={add.isPending}
          disabled={!number.trim()}
        >
          <Icon name="plus" />
          {t('Parcels_Add')}
        </Button>
      </form>
    </Block>
  );
}
