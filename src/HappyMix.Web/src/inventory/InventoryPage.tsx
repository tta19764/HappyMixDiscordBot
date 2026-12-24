import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Note, PageHead, Tabs } from '@/admin/parts';
import {
  type InventoryCurrency,
  type InventorySteamAccount,
  type InventorySummary,
  type MoneyIn,
  saveCurrency,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { LinkButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { BackLink, Empty, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { AccountsTab } from './AccountsTab';
import { AlertsTab } from './AlertsTab';
import { BoardTab } from './BoardTab';
import { ChangesTab } from './ChangesTab';
import { type ItemChoice, readChoice } from './filter';
import { ItemBrowser } from './ItemBrowser';
import { Overview } from './Overview';
import { TradeButtons } from './TradeLink';

const mineTabs: [string | undefined, TextKey][] = [
  [undefined, 'Grp_Overview'],
  ['items', 'Inv_AllItems'],
  ['cs2', 'Inv_Cs2'],
  ['dota2', 'Inv_Dota2'],
  ['changes', 'Inv_Changes'],
  ['alerts', 'Inv_Alerts'],
  ['board', 'Inv_Board'],
  ['accounts', 'Inv_Checks'],
];
const currencies: Record<InventoryCurrency, string> = { usd: '$ USD', eur: '€ EUR', uah: '₴ UAH' };

/** What one's CS2 and Dota 2 items are worth, or someone else's who shares it. */
export function InventoryPage({ memberId, tab, choice }: { memberId?: string; tab?: string; choice: ItemChoice }) {
  const t = useText();
  const { server, session, queries, person } = useServer();
  const member = memberId === session.userId ? undefined : memberId;
  const inventory = useQuery(queries.inventory(member));
  const tabs = member ? mineTabs.slice(0, 5) : mineTabs;
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  const { data } = inventory;
  const page = member ? `people/${member}/inventory` : 'inventory';
  const aside = (
    <div className="flex flex-wrap items-center gap-3">
      <Whose
        member={member}
        tab={tabs === mineTabs && !mineTabs.slice(0, 5).some(([key]) => key === open) ? undefined : open}
      />
      {data && <Currency money={data.money} />}
      {member && data && <TradeButtons accounts={data.accounts} />}
    </div>
  );
  return (
    <>
      {member ? (
        <>
          <BackLink href={`/app/servers/${server.id}/inventory`}>{t('Inv_Mine')}</BackLink>
          <header className="mt-2 mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
              <Avatar id={member} name={person(member).name} url={person(member).avatarUrl} className="size-11" />
              <h1 className="min-w-0 text-[1.375rem]/8 font-semibold wrap-anywhere md:text-[1.75rem]/9">
                {t('Inv_Of', person(member).name)}
              </h1>
            </div>
            {aside}
          </header>
        </>
      ) : (
        <PageHead title={t('Inv_Title')} lead={t('Inv_Lead')} aside={aside} />
      )}
      <Tabs
        label={t('Inv_Title')}
        page={page}
        open={open}
        items={tabs.map(([key, label]) => ({
          key,
          label: t(label),
          count: data && { alerts: data.alerts, cs2: data.cs2Items, dota2: data.dota2Items }[key ?? ''],
        }))}
      />
      {open === 'alerts' ? (
        <AlertsTab />
      ) : open === 'board' ? (
        <BoardTab />
      ) : (
        <Loaded query={inventory} skeleton="h-120">
          {(summary) =>
            summary.accounts.length === 0 ? (
              <NoSteam mine={summary.isMine} />
            ) : open === 'accounts' ? (
              <AccountsTab accounts={summary.accounts} />
            ) : open === 'changes' ? (
              <ChangesTab member={member} />
            ) : open === 'items' ? (
              // Steam's tags belong to a game.
              <Items
                key={open}
                member={member}
                owner={member ? summary.accounts : undefined}
                choice={{ ...choice, tags: undefined }}
              />
            ) : open === 'cs2' || open === 'dota2' ? (
              <Items
                key={open}
                member={member}
                owner={member ? summary.accounts : undefined}
                choice={{ ...choice, game: open }}
              />
            ) : (
              <Overview summary={summary} page={page} member={member} />
            )
          }
        </Loaded>
      )}
      {data && open !== 'accounts' && (
        <PriceNote summary={data} csFloat={open === 'cs2' && choice.prices === 'csFloat'} />
      )}
    </>
  );
}

/** Goes to the inventory of anyone who shares theirs. */
function Whose({ member, tab }: { member: string | undefined; tab: string | undefined }) {
  const t = useText();
  const { server, session, queries, person } = useServer();
  const navigate = useNavigate();
  const { data } = useQuery(queries.inventoryBoard);
  const others = data?.people.filter(({ userId }) => userId !== session.userId) ?? [];
  if (others.length === 0) return null;
  return (
    <select
      aria-label={t('Inv_Whose')}
      value={member ?? ''}
      onChange={({ target: { value } }) =>
        void navigate(
          value
            ? {
                to: '/servers/$serverId/people/$memberId/inventory/{-$tab}',
                params: { serverId: server.id, memberId: value, tab },
              }
            : { to: '/servers/$serverId/inventory/{-$tab}', params: { serverId: server.id, tab } },
        )
      }
      className={cn(inputClass, 'w-auto max-w-52')}
    >
      <option value="">{t('Inv_MyOwn')}</option>
      {/* Someone may have stopped sharing since. */}
      {member && !others.some(({ userId }) => userId === member) && (
        <option value={member}>{person(member).name}</option>
      )}
      {others.map(({ userId }) => (
        <option key={userId} value={userId}>
          {person(userId).name}
        </option>
      ))}
    </select>
  );
}

function Currency({ money }: { money: MoneyIn }) {
  const t = useText();
  const { server } = useServer();
  const change = useChange<InventoryCurrency>({
    refresh: [['inventory'], ['home']],
    send: (currency) => saveCurrency({ path: { guildId: server.id }, body: { currency }, throwOnError: true }),
  });
  return (
    <Segments
      label={t('Inv_Currency')}
      value={change.isPending ? change.variables : money.chosen}
      onChange={(currency) => change.mutate(currency)}
      options={(['usd', 'eur', 'uah'] as const).map((value) => ({ value, label: currencies[value] }))}
    />
  );
}

function NoSteam({ mine }: { mine: boolean }) {
  const t = useText();
  const { server } = useServer();
  return (
    <Empty title={t('Inv_NoSteam')} body={mine ? t('Inv_NoSteamBody') : undefined}>
      {mine && (
        <LinkButton variant="primary" href={`/app/servers/${server.id}/my-games/accounts`}>
          <Icon name="links" />
          {t('Mg_LinkSteam')}
        </LinkButton>
      )}
    </Empty>
  );
}

function Items({
  member,
  owner,
  choice,
}: {
  member: string | undefined;
  owner: InventorySteamAccount[] | undefined;
  choice: ItemChoice;
}) {
  const { server, queries } = useServer();
  const navigate = useNavigate();
  return (
    <ItemBrowser
      owner={owner}
      query={useInfiniteQuery(queries.inventoryItems(member, choice))}
      choice={choice}
      change={(next) =>
        void navigate({
          ...(member
            ? {
                to: '/servers/$serverId/people/$memberId/inventory/{-$tab}',
                params: { serverId: server.id, memberId: member, tab: next.game ?? 'items' },
              }
            : {
                to: '/servers/$serverId/inventory/{-$tab}',
                params: { serverId: server.id, tab: next.game ?? 'items' },
              }),
          search: readChoice({ ...next }),
          replace: true,
          resetScroll: false,
        })
      }
    />
  );
}

function PriceNote({ summary: { money, floatPrices }, csFloat }: { summary: InventorySummary; csFloat: boolean }) {
  const t = useText();
  const { format } = useServer();
  return (
    <div className="mt-6">
      <Note>
        {t(!csFloat ? 'Inv_PriceNote' : floatPrices ? 'Inv_CsFloatNote' : 'Inv_CsFloatLowestNote')}{' '}
        {money.ratesAt
          ? t('Inv_RatesNote', format.dayMonth(money.ratesAt))
          : money.chosen !== money.shown && t('Inv_RatesMissing')}
      </Note>
    </div>
  );
}
