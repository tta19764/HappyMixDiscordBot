import { type FormEvent, type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { Fold, Note } from '@/admin/parts';
import { type ParcelList, removeParcelKey, saveMyPhone, saveParcelKey } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, LinkButton, type Tone } from '@/components/ui';
import { Block } from '@/groups/parts';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { parcelParts } from './parts';

const account = 'https://new.novaposhta.ua/dashboard/settings/developers';

/** The three ways to follow parcels, what each shows, and how to turn it on. */
export function DetailsTab({ list }: { list: ParcelList }) {
  const t = useText();
  return (
    <div className="space-y-6">
      <section aria-labelledby="levels">
        <h2 id="levels" className="text-heading font-semibold">
          {t('Parcels_LevelsTitle')}
        </h2>
        <p className="mt-1 mb-4 max-w-prose text-text-muted">{t('Parcels_LevelsLead')}</p>
        <ol className="grid gap-3 md:grid-cols-3">
          <Level number={1} tone="good" state="Parcels_Works" />
          <Level number={2} tone={list.phone ? 'good' : 'plain'} state={list.phone ? 'Parcels_On' : 'Parcels_Off'} />
          <Level
            number={3}
            tone={list.key ? (list.key.rejected ? 'warn' : 'good') : 'plain'}
            state={list.key ? (list.key.rejected ? 'Parcels_Stopped' : 'Parcels_On') : 'Parcels_Off'}
          />
        </ol>
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Phone saved={list.phone} />
        <Key list={list} />
      </div>
    </div>
  );
}

function Level({ number, tone, state }: { number: 1 | 2 | 3; tone: Tone; state: TextKey }) {
  const t = useText();
  return (
    <li>
      <Card className="flex h-full flex-col p-4">
        <p className="mb-2 flex items-center justify-between gap-2">
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center rounded-full bg-surface-2 text-small font-semibold"
          >
            {number}
          </span>
          <Badge tone={tone}>{t(state)}</Badge>
        </p>
        <h3 className="font-semibold">{t(`Parcels_Level${number}`)}</h3>
        <p className="mt-1 text-small text-text-muted">{t(`Parcels_Level${number}Body`)}</p>
      </Card>
    </li>
  );
}

function Phone({ saved }: { saved: string | null }) {
  const t = useText();
  const { server } = useServer();
  const [phone, setPhone] = useState('');
  const save = useChange<string | null>({
    refresh: parcelParts,
    send: (value) => saveMyPhone({ path: { guildId: server.id }, body: { phone: value }, throwOnError: true }),
    done: (value) => t(value ? 'Parcels_PhoneSaved' : 'Parcels_PhoneForgotten'),
    after: () => setPhone(''),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (phone.trim()) save.mutate(phone);
  };
  return (
    <Block title={t('Parcels_PhoneTitle')}>
      <p className="-mt-1 mb-4 text-text-muted">{t('Parcels_PhoneLead')}</p>
      {saved && (
        <p className="mb-4 flex flex-wrap items-center gap-3">
          <span className="min-w-0 flex-1 font-medium tabular-nums">{t('Parcels_PhoneNow', saved)}</span>
          <Button onClick={() => save.mutate(null)} disabled={save.isPending}>
            {t('Parcels_ForgetPhone')}
          </Button>
        </p>
      )}
      <form onSubmit={submit} className="space-y-3">
        <Field label={t('Parcels_PhoneField')} hint={t('Parcels_PhoneSafe')}>
          <input
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={30}
            autoComplete="tel"
            placeholder="050 123 45 67"
            className={inputClass}
          />
        </Field>
        <Button type="submit" variant="primary" busy={save.isPending} disabled={!phone.trim()}>
          {t('Parcels_PhoneSave')}
        </Button>
      </form>
    </Block>
  );
}

function Key({ list }: { list: ParcelList }) {
  const t = useText();
  const { server, format } = useServer();
  const [key, setKey] = useState('');
  const path = { guildId: server.id };
  const connect = useChange({
    refresh: parcelParts,
    send: async () => {
      const { data } = await saveParcelKey({ path, body: { key }, throwOnError: true });
      toast.success(t.count('Parcels_KeyAdded', data.found));
    },
    after: () => setKey(''),
  });
  const remove = useChange({
    refresh: parcelParts,
    send: () => removeParcelKey({ path, throwOnError: true }),
    done: 'Parcels_KeyRemoved',
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (key.trim()) connect.mutate();
  };
  const works = list.key && !list.key.rejected;
  const guide = (
    <>
      <ol className="space-y-3">
        <Step number={1}>
          {t('Parcels_KeyStep1')}
          <LinkButton href={account} target="_blank" rel="noreferrer" className="mt-2">
            <Icon name="external" />
            {t('Parcels_KeyOpen')}
          </LinkButton>
        </Step>
        <Step number={2}>{t('Parcels_KeyStep2')}</Step>
        <Step number={3}>{t('Parcels_KeyStep3')}</Step>
        <Step number={4}>{t('Parcels_KeyStep4')}</Step>
      </ol>
      <form onSubmit={submit} className="space-y-3">
        <Field label={t('Parcels_KeyField')}>
          <input
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            maxLength={100}
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
        </Field>
        <Button type="submit" variant="primary" busy={connect.isPending} disabled={!key.trim()}>
          <Icon name="links" />
          {t('Parcels_KeySave')}
        </Button>
      </form>
    </>
  );
  return (
    <Block title={t('Parcels_KeyTitle')}>
      <p className="-mt-1 mb-4 text-text-muted">{t('Parcels_KeyLead')}</p>
      <div className="space-y-4">
        {list.key && (
          <>
            <Note tone={works ? 'plain' : 'warn'}>
              {t(works ? 'Parcels_KeyWorks' : 'Parcels_KeyDead')}
              {works && list.key.checkedAt && ` ${t('Parcels_CheckedAgo', format.ago(list.key.checkedAt))}.`}
            </Note>
            <Button busy={remove.isPending} onClick={() => remove.mutate()}>
              <Icon name="bin" />
              {t('Parcels_KeyRemove')}
            </Button>
          </>
        )}
        {works ? <Fold title={t('Parcels_KeyReplace')}>{guide}</Fold> : guide}
        <Fold title={t('Parcels_KeySafe')}>
          <ul className="list-disc space-y-2 pl-5 text-small text-text-muted">
            <li>{t('Parcels_KeySafe1')}</li>
            <li>{t('Parcels_KeySafe2')}</li>
            <li>{t('Parcels_KeySafe3')}</li>
            <li>{t('Parcels_KeySafe4')}</li>
          </ul>
        </Fold>
      </div>
    </Block>
  );
}

const Step = ({ number, children }: { number: number; children: ReactNode }) => (
  <li className="flex gap-3">
    <span
      aria-hidden="true"
      className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-caption font-semibold"
    >
      {number}
    </span>
    <span className="flex min-w-0 flex-1 flex-col items-start">{children}</span>
  </li>
);
