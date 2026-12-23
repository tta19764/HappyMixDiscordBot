import { type InventorySummary, shareInventory } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import { Card, LinkButton } from '@/components/ui';
import { Block, Toggle } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { BiggestChanges } from './ChangesTab';
import { gameNames, games } from './filter';
import { Change, ItemPicture, marketLink, useMoney } from './parts';
import { TradeLinks } from './TradeLink';
import { ValueChart } from './ValueChart';

export function Overview({
  summary,
  page,
  member,
}: {
  summary: InventorySummary;
  page: string;
  member: string | undefined;
}) {
  const t = useText();
  const { server } = useServer();
  const money = useMoney(summary.money.shown);
  const base = `/app/servers/${server.id}/${page}`;
  const { changes, unpriced } = summary;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="flex flex-wrap items-end justify-between gap-4 p-4 md:p-5">
          <div>
            <p className="text-small text-text-muted">{t('Inv_Total')}</p>
            <p className="text-[2rem]/10 font-semibold tabular-nums">{money.sum(summary.total)}</p>
          </div>
          <div className="flex gap-2 max-md:w-full">
            <Change label={t('Inv_Day')} value={changes.day} money={money.change} />
            <Change label={t('Inv_Week')} value={changes.week} money={money.change} />
            <Change label={t('Inv_Month')} value={changes.month} money={money.change} />
          </div>
        </Card>
        {games.map((game) => (
          <AppLink
            key={game}
            href={`${base}/${game}`}
            className="icon-host flex items-center gap-3 rounded-card border border-border bg-surface p-4 transition-colors duration-120 hover:border-border-hover hover:bg-hover md:p-5"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-small text-text-muted">{gameNames[game]}</span>
              <span className="block text-[1.375rem]/8 font-semibold tabular-nums">{money.sum(summary[game])}</span>
              <span className="block text-small text-text-subtle">
                {t.count('Inv_Pieces', game === 'cs2' ? summary.cs2Items : summary.dota2Items)}
              </span>
            </span>
            <Icon name="next" className="text-text-subtle" />
          </AppLink>
        ))}
      </div>
      {unpriced > 0 && (
        <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-text-muted">
          <p className="min-w-0 flex-1 basis-72">{t.count('Inv_Unpriced', unpriced)}</p>
          {summary.isMine && (
            <LinkButton href={`${base}/accounts`} className="max-md:w-full">
              {t('Inv_WhenPriced')}
            </LinkButton>
          )}
        </Card>
      )}
      <ValueChart days={summary.history} currency={summary.money.shown} />
      <BiggestChanges member={member} href={`${base}/changes`} />
      <div className={summary.isMine ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]' : ''}>
        <Block
          title={t('Inv_Best')}
          aside={
            <LinkButton href={`${base}/items`} className="min-h-8 px-3">
              {t('Inv_AllItems')}
            </LinkButton>
          }
        >
          {summary.best.length === 0 ? (
            <p className="text-text-muted">{t('Inv_ItemsEmptyBody')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {summary.best.map((item) => (
                <li key={`${item.game}-${item.marketName}`} className="flex items-center gap-3 py-2.5">
                  <ItemPicture item={item} className="h-14 w-18 rounded-control" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium wrap-anywhere">{marketLink(item)}</span>
                    <span className="text-small text-text-subtle">
                      {gameNames[item.game]}
                      {item.count > 1 && ` · ×${item.count}`}
                    </span>
                  </span>
                  <b className="font-semibold tabular-nums">{money.price(item.total)}</b>
                </li>
              ))}
            </ul>
          )}
        </Block>
        {summary.isMine && (
          <div className="space-y-4">
            <Sharing shares={summary.sharesValue} />
            <TradeLinks accounts={summary.accounts} shares={summary.sharesValue} />
          </div>
        )}
      </div>
    </div>
  );
}

export function useShareInventory() {
  const { server, queries } = useServer();
  return useChange<boolean>({
    refresh: [['inventory'], ['members'], ['cards']],
    send: (shares) => shareInventory({ path: { guildId: server.id }, body: { shares }, throwOnError: true }),
    show: (shares, set) => {
      set(queries.inventory(), (summary) => ({ ...summary, sharesValue: shares }));
      set(queries.inventoryBoard, (board) => ({ ...board, shares }));
    },
  });
}

function Sharing({ shares }: { shares: boolean }) {
  const t = useText();
  const { server } = useServer();
  const share = useShareInventory();
  return (
    <Block title={t('Inv_Who')}>
      <Toggle
        label={t('Inv_Share')}
        hint={t('Inv_ShareHint')}
        checked={shares}
        disabled={share.isPending}
        onChange={(on) => share.mutate(on)}
      />
      <LinkButton href={`/app/servers/${server.id}/inventory/board`} className="mt-3 w-full">
        <Icon name="leaderboard" />
        {t('Inv_Board')}
      </LinkButton>
    </Block>
  );
}
