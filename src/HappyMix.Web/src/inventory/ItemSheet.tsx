import { type ReactNode, useState } from 'react';
import type { AttachedItem, ExactItem, InventorySteamAccount, MoneyIn, PriceSource, SteamItem } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { LinkButton } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Field, inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { gameNames } from './filter';
import { floatText, useMoney } from './parts';
import { SkinView } from './SkinView';
import { TradeButtons } from './TradeLink';

/** Where the game puts each exterior on the scale of floats, from Factory New to Battle-Scarred. */
const exteriors = [
  { to: 0.07, tone: 'bg-mint' },
  { to: 0.15, tone: 'bg-mint/60' },
  { to: 0.38, tone: 'bg-warn/60' },
  { to: 0.45, tone: 'bg-warn' },
  { to: 1, tone: 'bg-danger' },
];

interface Props {
  item: SteamItem;
  money: MoneyIn;
  /** Whose prices the item came with; only CSFloat's tell what is attached costs. */
  prices: PriceSource;
  /** The accounts of the member who has it, to offer a trade; none when it is one's own. */
  owner?: InventorySteamAccount[];
  close: () => void;
}

/** A closer look at one item. */
export function ItemSheet({ item, money, prices, owner = [], close }: Props) {
  const t = useText();
  const { price } = useMoney(money.shown);
  const [copy, setCopy] = useState(0);
  const { copies = [] } = item;
  const exact = item.exact ?? copies[copy] ?? null;
  const trades = owner.some(({ tradeUrl }) => tradeUrl);
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={item.name}
      description={[gameNames[item.game], ...item.tags.map(({ label }) => label)].join(' · ')}
      footer={
        <div className="flex flex-wrap gap-2">
          {trades && <p className="w-full text-small text-text-muted">{t('Inv_TradeItem')}</p>}
          <TradeButtons accounts={owner} item={item.name} />
          {exact?.inspectUrl && (
            <LinkButton
              href={exact.inspectUrl}
              variant={trades ? undefined : 'primary'}
              className="flex-1 whitespace-nowrap"
            >
              {t('Inv_Inspect')}
            </LinkButton>
          )}
          <LinkButton href={item.url} target="_blank" rel="noreferrer" className="flex-1 whitespace-nowrap">
            {t('Inv_OpenOn', item.url.startsWith('https://csfloat.com/') ? 'CSFloat' : 'Steam')}
            <Icon name="external" />
          </LinkButton>
        </div>
      }
    >
      <div className="space-y-5">
        {copies.length > 1 && (
          <Field label={t('Inv_Copy')}>
            <select value={copy} onChange={(event) => setCopy(Number(event.target.value))} className={inputClass}>
              {copies.map(({ id, wear, pattern, attached }, index) => (
                <option key={id} value={index}>
                  {[
                    `${index + 1}.`,
                    wear !== null && t('Inv_Float', floatText(wear)),
                    pattern !== null && t('Inv_Pattern', String(pattern)),
                    attached.length > 0 && attached.map(({ name }) => name).join(', '),
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </option>
              ))}
            </select>
          </Field>
        )}
        <SkinView key={exact?.id} item={item} viewerUrl={exact?.viewerUrl ?? null} />
        {exact && exact.attached.length > 0 && (
          <Attached items={exact.attached} price={prices === 'csFloat' ? price : undefined} />
        )}
        {exact && exact.wear !== null && <Wear wear={exact.wear} pattern={exact.pattern} />}
        {exact && prices === 'csFloat' ? (
          <Prices exact={exact} price={price} />
        ) : (
          item.price !== null && (
            <dl>
              <Row label={t('Inv_LowestListing')}>{price(item.price)}</Row>
            </dl>
          )
        )}
      </div>
    </Sheet>
  );
}

const Row = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5">
    <dt className="min-w-0 text-text-muted wrap-anywhere">{label}</dt>
    <dd className="shrink-0 font-semibold tabular-nums">{children}</dd>
  </div>
);

function Wear({ wear, pattern }: { wear: number; pattern: number | null }) {
  const t = useText();
  return (
    <div>
      <p className="flex justify-between gap-4 font-medium tabular-nums">
        <span>{t('Inv_Float', wear.toFixed(9))}</span>
        {pattern !== null && <span className="text-text-muted">{t('Inv_Pattern', String(pattern))}</span>}
      </p>
      <div aria-hidden="true" className="relative mt-2 flex h-2 gap-0.5">
        {exteriors.map(({ to, tone }, index) => (
          <span key={to} className={tone} style={{ flexGrow: (to - (exteriors[index - 1]?.to ?? 0)) * 100 }} />
        ))}
        <span
          className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded-full bg-text ring-2 ring-surface"
          style={{ left: `${wear * 100}%` }}
        />
      </div>
    </div>
  );
}

function Prices({ exact, price }: { exact: ExactItem; price: (value: number) => string }) {
  const t = useText();
  const { format } = useServer();
  const { byFloat, lowest } = exact;
  return (
    <dl className="divide-y divide-border border-y border-border">
      {byFloat && (
        <Row label={t('Inv_AsGood')}>
          {byFloat.price === null ? (
            <span className="font-normal text-text-subtle">{t('Inv_NoListing')}</span>
          ) : (
            <a
              href={byFloat.url ?? undefined}
              target="_blank"
              rel="noreferrer"
              title={format.dayMonth(byFloat.checkedAt)}
              className="underline"
            >
              {price(byFloat.price)}
            </a>
          )}
        </Row>
      )}
      <Row label={t('Inv_LowestListing')}>
        {lowest === null ? <span className="font-normal text-text-subtle">{t('Inv_NoListing')}</span> : price(lowest)}
      </Row>
    </dl>
  );
}

/** What is on the item, with prices when they are known. */
function Attached({ items, price }: { items: AttachedItem[]; price?: (value: number) => string }) {
  const t = useText();
  const kinds = [...Map.groupBy(items, (item) => `${item.kind} ${item.name} ${item.scraped}`)];
  return (
    <section>
      <h3 className="font-semibold">{t('Inv_Attached')}</h3>
      {price && <p className="mt-0.5 text-small text-text-subtle">{t('Inv_AttachedNote')}</p>}
      <ul className="mt-2 divide-y divide-border">
        {kinds.map(([key, same]) => {
          const [item] = same;
          if (!item) return null;
          return (
            <li key={key} className="flex items-center gap-3 py-2">
              {item.imageUrl && (
                <img
                  src={item.imageUrl}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-9 w-12 shrink-0 object-contain"
                />
              )}
              <span className="min-w-0 flex-1 wrap-anywhere">
                {item.name}
                {same.length > 1 && ` ×${same.length}`}
                {item.scraped > 0 && (
                  <span className="block text-small text-text-subtle">{t('Inv_Scraped', String(item.scraped))}</span>
                )}
              </span>
              {price && (
                <span className="shrink-0 text-right tabular-nums">
                  {item.price === null ? (
                    <span className="text-text-subtle">{t('Inv_NoListing')}</span>
                  ) : same.length > 1 ? (
                    t('Inv_Each', price(item.price))
                  ) : (
                    price(item.price)
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
