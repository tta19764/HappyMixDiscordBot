import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { AccountCheck, InventoryLine, InventorySteamAccount, PriceReason } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, LinkButton, type Tone } from '@/components/ui';
import { Block } from '@/groups/parts';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { gameNames } from './filter';

const reasons: Record<PriceReason, TextKey> = { alert: 'Dev_ForAlert', new: 'Dev_NewItem', old: 'Dev_OldPrice' };

/** Which accounts count, how their last checks went, and what is read next. */
export function AccountsTab({ accounts }: { accounts: InventorySteamAccount[] }) {
  const t = useText();
  const { server, queries } = useServer();
  const [mine, setMine] = useState(true);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Block title={t('Inv_Accounts')}>
        <p className="-mt-1 mb-3 text-small text-text-muted">{t('Inv_AccountsLead')}</p>
        <ul className="mb-3 space-y-3">
          {accounts.map((account) => (
            <li key={account.id} className="rounded-control border border-border p-3">
              <p className="flex flex-wrap items-center gap-2">
                <b className="min-w-0 flex-1 font-medium wrap-anywhere">{account.name}</b>
                {account.isMain && accounts.length > 1 && <Badge tone="info">{t('Rec_Main')}</Badge>}
                {!account.counted && <Badge tone="warn">{t('Inv_NotCounted')}</Badge>}
              </p>
              {account.counted ? (
                <ul className="mt-2 divide-y divide-border border-t border-border">
                  {account.checks.map((check) => (
                    <Check key={check.game} check={check} />
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-small text-text-muted">{t('Inv_NotCountedWhy')}</p>
              )}
            </li>
          ))}
        </ul>
        <LinkButton href={`/app/servers/${server.id}/my-games/accounts`} className="w-full">
          <Icon name="links" />
          {t('Inv_ToAccounts')}
        </LinkButton>
      </Block>
      <Loaded query={useQuery(queries.inventoryQueue(mine))} skeleton="h-120">
        {(line) => <Line line={line} mine={mine} setMine={setMine} />}
      </Loaded>
    </div>
  );
}

function Check({ check }: { check: AccountCheck }) {
  const t = useText();
  const { format } = useServer();
  const [tone, label]: [Tone, TextKey] =
    check.status === null
      ? ['plain', 'Inv_Waiting']
      : check.status === 'ok'
        ? ['good', 'Rec_Ok']
        : check.status === 'private'
          ? ['warn', 'Rec_Private']
          : ['live', 'Rec_Failed'];
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-small">
      <span className="min-w-0 flex-1">
        {gameNames[check.game]}
        <span className="block text-text-subtle">
          {check.status === 'private'
            ? t('Inv_PrivateHelp')
            : check.status === 'failed'
              ? t('Inv_FailedHelp')
              : check.checkedAt && `${t.count('Inv_Pieces', check.items)} · ${format.ago(check.checkedAt)}`}
        </span>
      </span>
      <Badge tone={tone}>{t(label)}</Badge>
    </li>
  );
}

function Line({ line, mine, setMine }: { line: InventoryLine; mine: boolean; setMine: (mine: boolean) => void }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Block
      title={t('Inv_Next')}
      aside={
        <Segments
          label={t('Ev_Show')}
          value={mine ? 'mine' : 'all'}
          onChange={(value) => setMine(value === 'mine')}
          options={[
            { value: 'mine', label: t('Inv_LineMine') },
            { value: 'all', label: t('Inv_All') },
          ]}
        />
      }
    >
      <p className="-mt-1 mb-3 text-small text-text-muted">
        {t('Inv_NextLead', format.amount(line.everyMinutes), line.pricesPerRun, line.inventoriesPerRun)}
      </p>
      <dl className="mb-3 grid grid-cols-3 gap-2">
        {(
          [
            ['Inv_LinePrices', line.prices],
            ['Inv_LineYours', line.mine],
            ['Inv_LineInventories', line.inventories],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-control border border-border px-3 py-2">
            <dt className="text-caption text-text-subtle">{t(label)}</dt>
            <dd className="font-semibold tabular-nums">{format.number(value)}</dd>
          </div>
        ))}
      </dl>
      {line.first.length === 0 ? (
        <p className="text-text-muted">{t(mine ? 'Inv_LineNoneMine' : 'Inv_LineNone')}</p>
      ) : (
        <ol className="max-h-120 divide-y divide-border overflow-y-auto">
          {line.first.map((item) => (
            <li key={`${item.game}-${item.name}-${item.place}`} className="flex items-center gap-3 py-2">
              <span className="w-8 shrink-0 text-small text-text-subtle tabular-nums">#{item.place}</span>
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere">{item.name}</span>
                <span className="text-small text-text-subtle">
                  {gameNames[item.game]} · {t(reasons[item.reason])}
                </span>
              </span>
              <span className="shrink-0 text-small text-text-muted">
                {t('Inv_Within', format.amount(item.minutes))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Block>
  );
}
