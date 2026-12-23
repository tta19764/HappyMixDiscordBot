import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import { type CoinLine, type CoinsPage as Coins, rentRole, type ShopShelf, stopRental } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Bar, Button, Card, LinkButton } from '@/components/ui';
import { Block, Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { lookText } from '@/looks/worn';
import { Empty, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Bets } from './Bets';
import { Board } from './Board';
import { Looks } from './Looks';
import { Penalties } from './Penalties';
import { AppealBadge, refresh, useAppeal } from './parts';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Coin_Tab_mine'],
  ['shop', 'Coin_Tab_shop'],
  ['looks', 'Looks_Tab'],
  ['bets', 'Coin_Tab_bets'],
  ['board', 'Coin_Tab_board'],
  ['penalties', 'Coin_Tab_penalties'],
];

/** One's coins: where they came from and what they can be spent on. */
export function CoinsPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.coins);
  const shown = server.administrator ? tabs : tabs.filter(([key]) => key !== 'penalties');
  const [open] = shown.find(([key]) => key === tab) ?? [undefined];
  const { data } = query;
  const running = data && {
    shop: data.shop.filter(({ mine }) => mine).length,
    bets: data.bets.filter(({ state }) => state === 'open').length,
  };
  return (
    <>
      <PageHead
        title={t('Coins_Title')}
        lead={t('Coin_Lead')}
        aside={
          server.administrator && (
            <LinkButton href={`/app/servers/${server.id}/settings#cfg-coins`}>
              <Icon name="settings" />
              {t('Coin_Settings')}
            </LinkButton>
          )
        }
      />
      <Loaded query={query} skeleton="h-120">
        {(coins) =>
          coins.enabled ? (
            <>
              <Purse coins={coins} />
              <Tabs
                label={t('Coins_Title')}
                page="coins"
                open={open}
                items={shown.map(([key, label]) => ({
                  key,
                  label: t(label),
                  count: running?.[key as keyof typeof running] || undefined,
                }))}
              />
              {open === 'shop' ? (
                <Shop coins={coins} />
              ) : open === 'looks' ? (
                <Looks />
              ) : open === 'bets' ? (
                <Bets bets={coins.bets} />
              ) : open === 'board' ? (
                <Board />
              ) : open === 'penalties' ? (
                <Penalties />
              ) : (
                <Mine coins={coins} />
              )}
            </>
          ) : (
            <Empty title={t('Coin_Off')} body={t(server.administrator ? 'Coin_OffAdmin' : 'Coin_OffBody')} />
          )
        }
      </Loaded>
    </>
  );
}

/** The balance and the week, above every tab. */
function Purse({ coins }: { coins: Coins }) {
  const t = useText();
  const { server, format } = useServer();
  return (
    <Card className="mb-5 grid grid-cols-3 gap-x-4 gap-y-4 p-4 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] md:p-5">
      <div className="col-span-3 flex items-center gap-4 md:col-span-1">
        <span className="grid size-14 shrink-0 place-items-center rounded-card border border-border-strong bg-warn-tint text-warn">
          <Icon name="coin" className="size-7" />
        </span>
        <span className="min-w-0">
          <span className="block text-small text-text-muted">{t('Coin_Balance')}</span>
          <b className="block truncate text-[1.75rem]/9 font-semibold tabular-nums">{format.number(coins.balance)}</b>
        </span>
      </div>
      <Figure label={t('Coin_EarnedWeek')} tone={coins.earnedWeek > 0 ? 'text-mint' : undefined}>
        {format.signed(coins.earnedWeek)}
      </Figure>
      <Figure label={t('Coin_SpentWeek')}>{format.number(coins.spentWeek)}</Figure>
      <Figure label={t('Coin_Place')}>
        {coins.place === null ? '—' : <AppLink href={`/app/servers/${server.id}/coins/board`}>#{coins.place}</AppLink>}
      </Figure>
    </Card>
  );
}

const Figure = ({ label, tone, children }: { label: string; tone?: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col justify-center border-border md:border-l md:pl-5">
    <span className="text-small text-text-muted">{label}</span>
    <b className={cn('text-heading font-semibold tabular-nums', tone)}>{children}</b>
  </div>
);

function Mine({ coins }: { coins: Coins }) {
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <History lines={coins.history} appealDays={coins.appealDays} />
      <Earning coins={coins} />
    </div>
  );
}

/** What pays, and how far today is. */
function Earning({ coins: { earning } }: { coins: Coins }) {
  const t = useText();
  const { format } = useServer();
  const { voicePerHour, perMessage, messagesPerDay, messagesToday, voiceSecondsToday, weeklyTitle } = earning;
  const nothing = voicePerHour === 0 && (perMessage === 0 || messagesPerDay === 0) && weeklyTitle === 0;
  return (
    <Block title={t('Coin_Earn')}>
      <div className="space-y-4">
        {nothing && <p className="text-small text-text-muted">{t('Coin_EarnNothing')}</p>}
        {voicePerHour > 0 && (
          <div className="flex gap-3">
            <Icon name="voice" className="mt-0.5 text-text-subtle" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t('Coin_EarnVoice', t.count('Coins', voicePerHour))}</p>
              <p className="text-small text-text-muted">{t('Coin_TodayVoice', format.seconds(voiceSecondsToday))}</p>
            </div>
          </div>
        )}
        {perMessage > 0 && messagesPerDay > 0 && (
          <div className="flex gap-3">
            <Icon name="activity" className="mt-0.5 text-text-subtle" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t('Coin_EarnMessage', t.count('Coins', perMessage))}</p>
              <p className="mb-2 text-small text-text-muted">
                {t('Coin_TodayMessages', messagesToday, messagesPerDay)}
              </p>
              <Bar value={messagesToday / messagesPerDay} />
            </div>
          </div>
        )}
        {weeklyTitle > 0 && (
          <div className="flex gap-3">
            <Icon name="trophy" className="mt-0.5 text-text-subtle" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t('Coin_EarnTitle', t.count('Coins', weeklyTitle))}</p>
              <p className="text-small text-text-muted">{t('Coin_EarnTitleHint')}</p>
            </div>
          </div>
        )}
        <p className="border-t border-border pt-3 text-small text-text-subtle">{t('Coin_EarnHint')}</p>
      </div>
    </Block>
  );
}

const icons: Record<string, IconName> = {
  activity: 'voice',
  title: 'trophy',
  rent: 'shield',
  penalty: 'close',
  'appeal-refund': 'check',
  look: 'star',
  sound: 'sound',
  vote: 'votes',
  bet: 'trophy',
  'bet-win': 'trophy',
  'bet-refund': 'trophy',
};
const kinds = {
  activity: 'Coin_Kind_activity',
  title: 'Coin_Kind_title',
  rent: 'Coin_Kind_rent',
  penalty: 'Coin_Kind_penalty',
  'appeal-refund': 'Coin_Kind_appealRefund',
  look: 'Coin_Kind_look',
  sound: 'Coin_Kind_sound',
  vote: 'Coin_Kind_vote',
  bet: 'Coin_Kind_bet',
  'bet-win': 'Coin_Kind_betWin',
  'bet-refund': 'Coin_Kind_betRefund',
} as const satisfies Record<string, TextKey>;
const step = 25;

function History({ lines, appealDays }: { lines: CoinLine[]; appealDays: number }) {
  const t = useText();
  const { format, person } = useServer();
  const [shown, setShown] = useState(step);
  const appeal = useAppeal(appealDays);
  if (lines.length === 0) return <Empty title={t('Coin_NoHistory')} body={t('Coin_NoHistoryBody')} />;
  return (
    <Block title={t('Coin_History')}>
      <ul className="-my-1 divide-y divide-border">
        {lines.slice(0, shown).map((line) => (
          <li key={line.id} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-control border border-border bg-surface-2 text-text-subtle">
              <Icon name={icons[line.kind] ?? 'coin'} className="size-4.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {t(kinds[line.kind as keyof typeof kinds] ?? 'Coin_Kind_adjust')}
              </span>
              <span className="block text-small wrap-anywhere text-text-subtle">
                {[
                  line.kind === 'look' && line.note
                    ? t(lookText(line.note))
                    : line.kind === 'title' && line.note
                      ? t(`Title_${line.note}_week` as TextKey)
                      : line.note,
                  line.by && t('Coin_By', person(line.by).name),
                  format.ago(line.at),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <AppealBadge state={line.appeal} />
            {line.appeal === 'possible' && <Button onClick={() => appeal.ask(line)}>{t('Coin_Appeal')}</Button>}
            <b
              className={cn(
                'min-w-14 text-right font-semibold tabular-nums',
                line.amount > 0 ? 'text-mint' : line.amount < 0 ? 'text-text' : 'text-text-subtle',
              )}
            >
              {format.signed(line.amount)}
            </b>
          </li>
        ))}
      </ul>
      {lines.length > shown && (
        <Button className="mt-3 w-full" onClick={() => setShown(shown + step)}>
          {t('Mg_More')}
        </Button>
      )}
      {appeal.dialog}
    </Block>
  );
}

function Shop({ coins }: { coins: Coins }) {
  const t = useText();
  const { server } = useServer();
  const [stopping, setStopping] = useState<ShopShelf>();
  const rent = useChange<ShopShelf>({
    refresh,
    send: ({ roleId }) => rentRole({ path: { guildId: server.id }, body: { roleId }, throwOnError: true }),
    done: ({ name }) => t('Coin_Rented', name ?? ''),
  });
  const stop = useChange<ShopShelf>({
    refresh,
    send: ({ mine }) => stopRental({ path: { guildId: server.id, rentalId: mine?.id ?? 0 }, throwOnError: true }),
    done: 'Coin_Stopped',
    after: () => setStopping(undefined),
  });
  if (coins.shop.length === 0)
    return (
      <Empty
        title={t('Coin_ShopEmpty')}
        body={t(server.administrator ? 'Coin_ShopEmptyAdmin' : 'Coin_ShopEmptyBody')}
      />
    );
  return (
    <>
      <p className="mb-4 max-w-prose text-text-muted">{t('Coin_ShopLead')}</p>
      <ul className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-3">
        {coins.shop.map((item) => (
          <li key={item.roleId} className="flex min-w-0">
            <Shelf
              item={item}
              balance={coins.balance}
              busy={rent.isPending}
              rent={() => rent.mutate(item)}
              stop={() => setStopping(item)}
            />
          </li>
        ))}
      </ul>
      {stopping && (
        <Confirm
          open
          close={() => setStopping(undefined)}
          title={t('Coin_StopAsk', stopping.name ?? t('Coin_GoneRole'))}
          action={t('Coin_Stop')}
          busy={stop.isPending}
          onConfirm={() => stop.mutate(stopping)}
        >
          <p>{t('Coin_StopBody')}</p>
        </Confirm>
      )}
    </>
  );
}

function Shelf({
  item,
  balance,
  busy,
  rent,
  stop,
}: {
  item: ShopShelf;
  balance: number;
  busy: boolean;
  rent: () => void;
  stop: () => void;
}) {
  const t = useText();
  const { format } = useServer();
  const { mine, pricePerHour } = item;
  const hours = Math.floor(balance / pricePerHour);
  return (
    <Card className={cn('flex w-full min-w-0 flex-col gap-4 p-4', mine && 'border-mint')}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-1 size-4 shrink-0 rounded-full border border-border-strong"
          style={{ backgroundColor: item.color ?? undefined }}
        />
        <span className="min-w-0 flex-1">
          <b className="block truncate text-heading font-semibold">{item.name ?? t('Coin_GoneRole')}</b>
          <span className="block text-small text-text-muted">
            {t('Coin_AnHour', t.count('Coins', pricePerHour))}
            {item.renters > 0 && ` · ${t.count('Coin_Renters', item.renters)}`}
          </span>
        </span>
        {mine && <Badge tone="good">{t('Coin_Yours')}</Badge>}
      </div>
      <p className="flex-1 text-small text-text-subtle">
        {mine
          ? t('Coin_NextHour', format.time(mine.paidUntil))
          : !item.canGive
            ? t('Coin_CantGive')
            : hours > 0
              ? t.count('Coin_Lasts', hours)
              : t('Coin_Missing', t.count('Coins', pricePerHour - balance))}
      </p>
      {mine ? (
        <Button onClick={stop}>{t('Coin_Stop')}</Button>
      ) : (
        <Button variant="primary" busy={busy} disabled={!item.canGive || hours <= 0} onClick={rent}>
          {t('Coin_RentFor', t.count('Coins', pricePerHour))}
        </Button>
      )}
    </Card>
  );
}
