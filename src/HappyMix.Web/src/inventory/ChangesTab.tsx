import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Note } from '@/admin/parts';
import type { ItemChange, ItemChanges } from '@/api/generated';
import type { ChangeChoice } from '@/api/queries';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, LinkButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { Empty, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { gameNames, games } from './filter';
import { ItemPicture, marketLink, useMoney } from './parts';

const periods = ['1', '7', '30'] as const;

/** Which items became more or less expensive, and by how much. */
export function ChangesTab({ member }: { member: string | undefined }) {
  const t = useText();
  const { queries } = useServer();
  const [choice, setChoice] = useState<ChangeChoice>({ days: 7, sort: 'money' });
  const query = useQuery(queries.itemChanges(member, choice));
  const change = (next: Partial<ChangeChoice>) => setChoice({ ...choice, ...next });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <Labelled label={t('Inv_ChangesPeriod')}>
          <Segments
            label={t('Inv_ChangesPeriod')}
            value={String(choice.days) as (typeof periods)[number]}
            options={periods.map((value) => ({ value, label: t(`Inv_ChangesAgo_${value}`) }))}
            onChange={(days) => change({ days: Number(days) })}
          />
        </Labelled>
        <Labelled label={t('Inv_Game')}>
          <Segments
            label={t('Inv_Game')}
            value={choice.game ?? 'all'}
            options={[
              { value: 'all', label: t('Inv_All') },
              ...games.map((value) => ({ value, label: gameNames[value] })),
            ]}
            onChange={(game) => change({ game: game === 'all' ? undefined : game })}
          />
        </Labelled>
        <Labelled label={t('Inv_ChangesSort')}>
          <Segments
            label={t('Inv_ChangesSort')}
            value={choice.sort}
            options={(['money', 'percent'] as const).map((value) => ({ value, label: t(`Inv_ChangesSort_${value}`) }))}
            onChange={(sort) => change({ sort })}
          />
        </Labelled>
      </div>
      <Loaded query={query} skeleton="h-120">
        {(changes) => (
          <div className={cn('space-y-4 transition-opacity duration-120', query.isPlaceholderData && 'opacity-50')}>
            <Changes changes={changes} />
          </div>
        )}
      </Loaded>
    </div>
  );
}

const Labelled = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0">
    <p aria-hidden="true" className="mb-1.5 text-small text-text-muted">
      {label}
    </p>
    {children}
  </div>
);

const nothing = ({ rose, fell, same }: ItemChanges) => rose + fell + same === 0;

function Changes({ changes }: { changes: ItemChanges }) {
  const t = useText();
  const { format } = useServer();
  const money = useMoney(changes.money.shown);
  if (nothing(changes)) return <Empty title={t('Inv_ChangesNone')} body={t('Inv_ChangesNoneBody')} />;
  const { up, down, keptSince } = changes;
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ['Inv_Rose', up],
            ['Inv_Fell', down],
            ['Inv_NetChange', up + down],
          ] as const
        ).map(([label, value]) => (
          <Card key={label} className="p-4">
            <dt className="text-small text-text-subtle">{t(label)}</dt>
            <dd className={cn('text-heading font-semibold tabular-nums', tone(value))}>{money.priceChange(value)}</dd>
          </Card>
        ))}
      </dl>
      {keptSince && <Note>{t('Inv_KeptSince', format.dayMonth(noon(keptSince)))}</Note>}
      <Sides changes={changes} />
      <p className="text-small text-text-subtle">{t('Inv_ChangesNote')}</p>
    </>
  );
}

const tone = (value: number) => (value > 0 ? 'text-mint' : value < 0 ? 'text-danger' : 'text-text-muted');

/** The items that rose next to those that fell, always the same height. */
function Sides({ changes, max }: { changes: ItemChanges; max?: number }) {
  const t = useText();
  const [all, setAll] = useState(false);
  const { risers, fallers, rose, fell, keptSince } = changes;
  const shown = max ?? (all ? undefined : 10);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(
        [
          ['Inv_Rose', 'Inv_NoRose', risers, rose],
          ['Inv_Fell', 'Inv_NoFell', fallers, fell],
        ] as const
      ).map(([title, none, items, count]) => (
        <Block key={title} title={t(title)} aside={<Badge>{count}</Badge>}>
          {items.length === 0 ? (
            <p className="text-text-muted">{t(none)}</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.slice(0, shown).map((change) => (
                <Row
                  key={`${change.item.game}-${change.item.marketName}`}
                  change={change}
                  currency={changes.money.shown}
                  dated={keptSince !== null}
                />
              ))}
            </ul>
          )}
          {all && count > items.length && (
            <p className="mt-3 text-small text-text-subtle">{t('Inv_ChangesTop', items.length, count)}</p>
          )}
        </Block>
      ))}
      {!max && !all && Math.max(risers.length, fallers.length) > 10 && (
        <Button onClick={() => setAll(true)} className="w-full lg:col-span-2">
          {t('Inv_ChangesMore')}
        </Button>
      )}
    </div>
  );
}

function Row({
  change,
  currency,
  dated,
}: {
  change: ItemChange;
  currency: ItemChanges['money']['shown'];
  dated: boolean;
}) {
  const t = useText();
  const { format } = useServer();
  const money = useMoney(currency);
  const { item, before, now, total, percent, since } = change;
  const up = total > 0;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <ItemPicture item={item} className="h-14 w-18 rounded-control max-sm:w-14" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">
          {marketLink(item)}
          {item.count > 1 && <span className="font-normal text-text-subtle"> ×{item.count}</span>}
        </span>
        <span className="block text-small text-text-subtle tabular-nums">
          {t('Inv_WasNow', money.price(before), money.price(now))}
          {dated && ` · ${t('Inv_SinceDay', format.dayMonth(noon(since)))}`}
        </span>
      </span>
      <span className={cn('shrink-0 text-right tabular-nums', tone(total))}>
        <b className="block font-semibold">{money.priceChange(total)}</b>
        <span className="flex items-center justify-end gap-0.5 text-small">
          <Icon name={up ? 'up' : 'chevron'} className="size-3.5" />
          {format.number(Math.abs(percent), Math.abs(percent) < 10 ? 1 : 0)}%
        </span>
      </span>
    </li>
  );
}

/** The three biggest changes each way, on the overview. */
export function BiggestChanges({ member, href }: { member: string | undefined; href: string }) {
  const t = useText();
  const { queries } = useServer();
  const { data } = useQuery(queries.itemChanges(member, { days: 7, sort: 'money' }));
  if (!data || data.rose + data.fell === 0) return null;
  return (
    <section aria-label={t('Inv_ChangesWeek')} className="space-y-3">
      <div className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1 text-heading font-semibold">{t('Inv_ChangesWeek')}</h2>
        <LinkButton href={href} className="min-h-8 px-3">
          {t('Inv_AllChanges')}
        </LinkButton>
      </div>
      <Sides changes={data} max={3} />
    </section>
  );
}
