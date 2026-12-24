import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Share, View } from 'react-native';
import {
  type MyAccounts as Accounts,
  createAccountRequest,
  type NewAccountRequest,
  revokeAccountRequest,
  unlinkAccount,
} from '@/api/generated';
import type { TextKey } from '@/lib/textKey';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import { useSettings } from '../session';
import { Button, Facts, Loaded, PersonRow, Section, Sheet, Txt } from '../ui';

const parts = [['my-accounts'], ['people'], ['groups'], ['plan'], ['home']];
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
    <>
      <Section title="Discord">
        {rows.map(({ id, hint, removable }) => (
          <PersonRow key={id} id={id} note={id === session.userId ? `${hint} · ${t('Acc_You')}` : hint}>
            {removable && <Button onPress={() => setLeaving(id)}>{t('Acc_Unlink')}</Button>}
          </PersonRow>
        ))}
        {accounts.alternates.length === 0 && (
          <Txt size="small" tone="muted">
            {t('Acc_None')}
          </Txt>
        )}
      </Section>
      {accounts.isPrimary ? (
        <Requests accounts={accounts} />
      ) : (
        <Section title={t('Acc_New')}>
          <Txt tone="muted">{t('Acc_FromMain', person(accounts.primaryId).name)}</Txt>
        </Section>
      )}
      <Section title={t('Acc_Effects')}>
        {effects.map((effect) => (
          <Txt key={effect}>{`• ${t(effect)}`}</Txt>
        ))}
      </Section>
      {leaving && <Unlink id={leaving} close={() => setLeaving(undefined)} />}
    </>
  );
}

/** Links for another account to approve. Each works once and its address is shown once. */
function Requests({ accounts }: { accounts: Accounts }) {
  const t = useText();
  const { site } = useSettings();
  const { server, format } = useServer();
  const [made, setMade] = useState<NewAccountRequest>();
  const path = { guildId: server.id };
  const address = made && `${site}/links/${server.id}/approve/${made.id}?t=${encodeURIComponent(made.token)}`;
  const create = useChange({
    parts: [['my-accounts']],
    send: async () => setMade((await createAccountRequest({ path, throwOnError: true })).data),
  });
  const revoke = useChange<string>({
    parts: [['my-accounts']],
    send: (requestId) => revokeAccountRequest({ path: { ...path, requestId }, throwOnError: true }),
    done: () => t('Acc_Revoked'),
    after: (id) => made?.id === id && setMade(undefined),
  });
  return (
    <Section title={t('Acc_New')}>
      {steps.map((step, index) => (
        <Txt key={step}>{`${index + 1}. ${t(step)}`}</Txt>
      ))}
      {address && (
        <>
          <Txt size="small" selectable>
            {address}
          </Txt>
          <Button icon="copy" kind="primary" onPress={() => void Share.share({ message: address })}>
            {t('Mbr_CopyLink')}
          </Button>
          <Txt size="small" tone="warn">
            {t('Acc_Once')}
          </Txt>
        </>
      )}
      {accounts.refusal ? (
        <Txt size="small" tone="muted">
          {accounts.refusal}
        </Txt>
      ) : (
        <Button
          icon="links"
          kind={address ? 'plain' : 'primary'}
          busy={create.isPending}
          onPress={() => create.mutate()}
        >
          {t('Acc_Create')}
        </Button>
      )}
      {accounts.requests.length > 0 && <Txt bold>{t('Acc_Open')}</Txt>}
      {accounts.requests.map((request) => (
        <View key={request.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Txt size="small">{t('Acc_Made', format.moment(request.createdAt))}</Txt>
            <Txt size="small" tone="subtle">
              {t('Acc_Until', format.moment(request.expiresAt))}
            </Txt>
          </View>
          <Button busy={revoke.isPending} onPress={() => revoke.mutate(request.id)}>
            {t('Acc_Revoke')}
          </Button>
        </View>
      ))}
    </Section>
  );
}

function Unlink({ id, close }: { id: string; close: () => void }) {
  const t = useText();
  const { server, queries, person } = useServer();
  const query = useQuery(queries.unlinkPreview(id));
  const unlink = useChange<void, { data: { rolesFailed: boolean } }>({
    parts,
    send: () => unlinkAccount({ path: { guildId: server.id, accountId: id }, throwOnError: true }),
    done: (_, { data }) => t(data.rolesFailed ? 'Acc_RolesFailed' : 'Acc_Unlinked'),
    after: close,
  });
  const list = (names: string[]) => (names.length > 0 ? names.join(', ') : t('Mem_NoSteam'));
  return (
    <Sheet open close={close} title={t('Acc_UnlinkAsk', person(id).name)}>
      <Loaded query={query}>
        {(preview) => {
          const main = person(preview.primaryId).name;
          const other = person(preview.alternateId).name;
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
              <Txt tone="muted">{t('Acc_HoursBack', main, other)}</Txt>
              <Button kind="danger" busy={unlink.isPending} onPress={() => unlink.mutate()}>
                {t('Acc_Unlink')}
              </Button>
            </>
          );
        }}
      </Loaded>
      <Button onPress={close}>{t('Cancel')}</Button>
    </Sheet>
  );
}
