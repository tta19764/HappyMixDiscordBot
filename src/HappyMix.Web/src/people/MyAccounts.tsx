import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Facts } from '@/admin/parts';
import {
  type MyAccounts as Accounts,
  createAccountRequest,
  type NewAccountRequest,
  revokeAccountRequest,
  type UnlinkPreview,
  unlinkAccount,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Badge, Button } from '@/components/ui';
import { Block, Confirm } from '@/groups/parts';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const refresh = [['my-accounts'], ['people'], ['groups'], ['plan'], ['home']];
const steps: TextKey[] = ['Acc_Step1', 'Acc_Step2', 'Acc_Step3'];
const effects: TextKey[] = ['Acc_Effect1', 'Acc_Effect2', 'Acc_Effect3', 'Acc_Effect4', 'Acc_Effect5'];

/** One's own Discord accounts on this server: they count as one member. */
export function MyAccounts() {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.myAccounts)}>{(accounts) => <Family accounts={accounts} />}</Loaded>;
}

function Family({ accounts }: { accounts: Accounts }) {
  const t = useText();
  const { session, person, format } = useServer();
  const [leaving, setLeaving] = useState<string>();
  const rows = [
    { id: accounts.primaryId, hint: t('Lnk_Main'), removable: false },
    ...accounts.alternates.map((link) => ({
      id: link.alternateId,
      hint: t('Rec_LinkedAt', format.date(link.linkedAt)),
      removable: accounts.isPrimary || link.alternateId === session.userId,
    })),
  ];
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Block title={t('Prof_Accounts')}>
        <ul className="divide-y divide-border">
          {rows.map(({ id, hint, removable }) => {
            const { name, avatarUrl } = person(id);
            return (
              <li key={id} className="flex min-h-14 items-center gap-3 py-2">
                <Avatar id={id} name={name} url={avatarUrl} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="truncate">{name}</span>
                    {id === session.userId && <Badge>{t('Acc_You')}</Badge>}
                  </span>
                  <span className="block text-small text-text-subtle">{hint}</span>
                </span>
                {removable && (
                  <Button aria-label={`${t('Acc_Unlink')}: ${name}`} onClick={() => setLeaving(id)}>
                    {t('Acc_Unlink')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {accounts.alternates.length === 0 && <p className="mt-2 text-small text-text-muted">{t('Acc_None')}</p>}
      </Block>
      {accounts.isPrimary ? (
        <Requests accounts={accounts} />
      ) : (
        <Block title={t('Acc_New')}>
          <p className="text-text-muted">{t('Acc_FromMain', person(accounts.primaryId).name)}</p>
        </Block>
      )}
      <Block title={t('Acc_Effects')} className="lg:col-span-2">
        <ul className="space-y-2">
          {effects.map((effect) => (
            <li key={effect} className="flex gap-3">
              <Icon name="check" className="mt-0.5 shrink-0 text-mint" />
              <span>{t(effect)}</span>
            </li>
          ))}
        </ul>
      </Block>
      <Unlink id={leaving} close={() => setLeaving(undefined)} />
    </div>
  );
}

/** Links for another account to approve. Each works once and its address is shown once. */
function Requests({ accounts }: { accounts: Accounts }) {
  const t = useText();
  const { server, format } = useServer();
  const [made, setMade] = useState<NewAccountRequest>();
  const path = { guildId: server.id };
  // The other account may not have the new site yet, so it approves on the page that everyone has.
  const address =
    made && `${location.origin}/links/${server.id}/approve/${made.id}?t=${encodeURIComponent(made.token)}`;
  const create = useChange({
    send: async () => setMade((await createAccountRequest({ path, throwOnError: true })).data),
    refresh: [['my-accounts']],
  });
  const revoke = useChange<string>({
    send: (requestId) => revokeAccountRequest({ path: { ...path, requestId }, throwOnError: true }),
    done: 'Acc_Revoked',
    after: (id) => made?.id === id && setMade(undefined),
    refresh: [['my-accounts']],
  });
  const copy = () =>
    address &&
    navigator.clipboard.writeText(address).then(
      () => void toast.success(t('Mbr_LinkCopied')),
      () => void toast.error(t('Mbr_LinkNotCopied')),
    );
  return (
    <Block title={t('Acc_New')}>
      <ol className="mb-4 space-y-2">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3">
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-caption font-semibold"
            >
              {index + 1}
            </span>
            <span>{t(step)}</span>
          </li>
        ))}
      </ol>
      {address && (
        <div className="page-in mb-4 space-y-2 rounded-card border border-border-strong bg-sunken p-3">
          <div className="flex gap-2">
            <input
              readOnly
              value={address}
              aria-label={t('Acc_Address')}
              onFocus={(event) => event.target.select()}
              className={inputClass}
            />
            <Button onClick={() => void copy()}>
              <Icon name="copy" />
              {t('Mbr_CopyLink')}
            </Button>
          </div>
          <p className="text-small text-warn">{t('Acc_Once')}</p>
        </div>
      )}
      {accounts.refusal ? (
        <p className="text-small text-text-muted">{accounts.refusal}</p>
      ) : (
        <Button
          variant={address ? 'secondary' : 'primary'}
          disabled={create.isPending}
          onClick={() => create.mutate()}
          className="w-full"
        >
          <Icon name="links" />
          {t('Acc_Create')}
        </Button>
      )}
      {accounts.requests.length > 0 && (
        <>
          <h3 className="mt-5 mb-1 font-medium">{t('Acc_Open')}</h3>
          <ul className="divide-y divide-border">
            {accounts.requests.map((request) => (
              <li key={request.id} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 text-small">
                  {t('Acc_Made', format.moment(request.createdAt))}
                  <span className="block text-text-subtle">{t('Acc_Until', format.moment(request.expiresAt))}</span>
                </span>
                <Button disabled={revoke.isPending} onClick={() => revoke.mutate(request.id)}>
                  {t('Acc_Revoke')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Block>
  );
}

function Unlink({ id, close }: { id: string | undefined; close: () => void }) {
  const t = useText();
  const { server, queries, person } = useServer();
  const query = useQuery({ ...queries.unlinkPreview(id ?? ''), enabled: !!id });
  const unlink = useChange<string>({
    send: async (accountId) => {
      const { data } = await unlinkAccount({ path: { guildId: server.id, accountId }, throwOnError: true });
      if (data.rolesFailed) toast.warning(t('Acc_RolesFailed'));
    },
    done: 'Acc_Unlinked',
    after: close,
    refresh,
  });
  return (
    <Confirm
      open={!!id}
      close={close}
      title={t('Acc_UnlinkAsk', id ? person(id).name : '')}
      action={t('Acc_Unlink')}
      busy={unlink.isPending}
      ready={!!query.data}
      onConfirm={() => id && unlink.mutate(id)}
    >
      {id && <Loaded query={query}>{(preview) => <Effect preview={preview} />}</Loaded>}
    </Confirm>
  );
}

function Effect({ preview }: { preview: UnlinkPreview }) {
  const t = useText();
  const { person, format } = useServer();
  const main = person(preview.primaryId).name;
  const other = person(preview.alternateId).name;
  const list = (names: string[]) => (names.length > 0 ? format.list(names) : t('Mem_NoSteam'));
  return (
    <>
      <Facts
        facts={[
          [t('Acc_Keeps', other), list(preview.alternateKeeps)],
          [t('Acc_Loses', other), list(preview.alternateLoses)],
          [
            t('Acc_Organizes', other),
            preview.alternateStillOrganizes.length > 0 && list(preview.alternateStillOrganizes),
          ],
        ]}
      />
      <p>{t('Acc_HoursBack', main, other)}</p>
    </>
  );
}
