import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { AccountCheck, InventorySteamAccount, PriceReason } from '@/api/generated';
import { gameNames } from '@/inventory/filter';
import type { TextKey } from '@/lib/textKey';
import { useServer, useText } from '../server';
import { Badge, Button, Card, Facts, Loaded, Section, Segments, type Tone, Txt } from '../ui';

const reasons: Record<PriceReason, TextKey> = { alert: 'Dev_ForAlert', new: 'Dev_NewItem', old: 'Dev_OldPrice' };

/** Which accounts count, how their last checks went, and what is read next. */
export function Checks({ accounts }: { accounts: InventorySteamAccount[] }) {
  const t = useText();
  const { queries, format } = useServer();
  const [mine, setMine] = useState(true);
  return (
    <>
      <Txt tone="muted">{t('Inv_AccountsLead')}</Txt>
      {accounts.map((account) => (
        <Card key={account.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Txt bold style={{ flex: 1 }}>
              {account.name}
            </Txt>
            {account.isMain && accounts.length > 1 && <Badge tone="info">{t('Rec_Main')}</Badge>}
            {!account.counted && <Badge tone="warn">{t('Inv_NotCounted')}</Badge>}
          </View>
          {account.counted ? (
            account.checks.map((check) => <Check key={check.game} check={check} />)
          ) : (
            <Txt size="small" tone="muted">
              {t('Inv_NotCountedWhy')}
            </Txt>
          )}
        </Card>
      ))}
      <Button icon="links" onPress={() => router.push('/accounts')}>
        {t('Inv_ToAccounts')}
      </Button>
      <Txt size="heading">{t('Inv_Next')}</Txt>
      <Segments
        value={mine ? 'mine' : 'all'}
        onChange={(value) => setMine(value === 'mine')}
        options={[
          { value: 'mine', label: t('Inv_LineMine') },
          { value: 'all', label: t('Inv_All') },
        ]}
      />
      <Loaded query={useQuery(queries.inventoryQueue(mine))}>
        {(line) => (
          <Section title={t('Inv_LinePrices')}>
            <Txt size="small" tone="muted">
              {t('Inv_NextLead', format.span(line.everyMinutes), line.pricesPerRun, line.inventoriesPerRun)}
            </Txt>
            <Facts
              facts={[
                [t('Inv_LinePrices'), format.number(line.prices)],
                [t('Inv_LineYours'), format.number(line.mine)],
                [t('Inv_LineInventories'), format.number(line.inventories)],
              ]}
            />
            {line.first.length === 0 && <Txt tone="muted">{t(mine ? 'Inv_LineNoneMine' : 'Inv_LineNone')}</Txt>}
            {line.first.map((item) => (
              <View key={`${item.game}-${item.name}-${item.place}`} style={{ flexDirection: 'row', gap: 10 }}>
                <Txt size="small" tone="subtle" style={{ width: 40 }}>
                  {`#${item.place}`}
                </Txt>
                <View style={{ flex: 1 }}>
                  <Txt size="small">{item.name}</Txt>
                  <Txt size="caption" tone="subtle">
                    {`${gameNames[item.game]} · ${t(reasons[item.reason])}`}
                  </Txt>
                </View>
                <Txt size="small" tone="muted">
                  {t('Inv_Within', format.span(item.minutes))}
                </Txt>
              </View>
            ))}
          </Section>
        )}
      </Loaded>
    </>
  );
}

const looks: Record<NonNullable<AccountCheck['status']>, [Tone, TextKey]> = {
  ok: ['good', 'Rec_Ok'],
  private: ['warn', 'Rec_Private'],
  failed: ['bad', 'Rec_Failed'],
};

function Check({ check }: { check: AccountCheck }) {
  const t = useText();
  const { format } = useServer();
  const [tone, label] = check.status === null ? (['plain', 'Inv_Waiting'] as const) : looks[check.status];
  const note =
    check.status === 'private'
      ? t('Inv_PrivateHelp')
      : check.status === 'failed'
        ? t('Inv_FailedHelp')
        : check.checkedAt && `${t.count('Inv_Pieces', check.items)} · ${format.ago(check.checkedAt)}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Txt size="small">{gameNames[check.game]}</Txt>
        {note ? (
          <Txt size="small" tone="subtle">
            {note}
          </Txt>
        ) : null}
      </View>
      <Badge tone={tone}>{t(label)}</Badge>
    </View>
  );
}
