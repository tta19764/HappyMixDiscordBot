import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Note } from '@/admin/parts';
import { changeLook, type LookKind, type LooksPage, type LookTile, rentLook } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { artists } from '@/looks/credits';
import { Dressed } from '@/looks/Dressed';
import { kinds, lookText, nothing } from '@/looks/kinds';
import { Sample } from '@/looks/Sample';
import { Worn } from '@/looks/worn';
import { CardView } from '@/people/CardView';
import { asSeen } from '@/people/card';
import { Empty, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { refresh } from './parts';

const all = [...refresh, ['people'], ['looks']];

/** Looks to try on for free and to rent by the week. */
export function Looks() {
  const t = useText();
  const { server, queries } = useServer();
  return (
    <Loaded query={useQuery(queries.looks)} skeleton="h-120">
      {(page) =>
        page.enabled ? (
          <Wardrobe page={page} />
        ) : (
          <Empty title={t('Looks_OffTitle')} body={t(server.administrator ? 'Looks_OffAdmin' : 'Coin_OffBody')} />
        )
      }
    </Loaded>
  );
}

function Wardrobe({ page }: { page: LooksPage }) {
  const t = useText();
  const { session, queries } = useServer();
  const { data: card } = useQuery(queries.card(session.userId));
  const [tried, setTried] = useState<Partial<Record<LookKind, string>>>({});
  const picked = page.looks.filter(({ id, kind }) => tried[kind] === id);
  const [only] = picked;
  const earned = page.looks.filter((look) => look.earned);
  const worn = Object.fromEntries(page.looks.filter(({ mine }) => mine?.worn).map(({ kind, id }) => [kind, id]));
  const press = ({ id, kind }: LookTile) => setTried({ ...tried, [kind]: tried[kind] === id ? undefined : id });
  const stop = () => setTried({});
  const seen = { ...nothing, ...worn };
  for (const kind of kinds) seen[kind] = tried[kind] ?? seen[kind];
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label={t('Looks_Preview')} className="lg:sticky lg:top-6 lg:order-last">
        <div className="mb-2 flex min-h-8 items-center gap-2">
          <h2 className="flex-1 text-small font-medium text-text-muted">{t('Looks_Preview')}</h2>
          {picked.length > 0 && (
            <Button className="min-h-8 px-2.5 text-small" onClick={stop}>
              {t('Looks_StopTrying')}
            </Button>
          )}
        </div>
        <Worn value={(id) => (id === session.userId ? seen : null)}>
          <Dressed
            id={session.userId}
            className="overflow-hidden rounded-card border border-border-strong bg-surface pb-4 shadow-float max-lg:mx-auto max-lg:max-w-80"
          >
            {card ? <CardView card={card.mine ? asSeen(card, card.mine) : card} still /> : <div className="h-80" />}
          </Dressed>
        </Worn>
      </section>
      <div className="min-w-0 space-y-6">
        <p className="max-w-prose text-text-muted">{t('Looks_Lead')}</p>
        {page.free && <Note>{t('Looks_AdminsFree')}</Note>}
        {kinds.map((kind) => {
          const looks = page.looks.filter((look) => look.kind === kind && !look.earned);
          return (
            looks.length > 0 && (
              <section key={kind} aria-labelledby={`looks-${kind}`}>
                <h2 id={`looks-${kind}`} className="text-heading font-semibold">
                  {t(`Looks_Kind_${kind}`)}
                </h2>
                <p className="mb-3 text-small text-text-subtle">{t(`Looks_Kind_${kind}_Hint`)}</p>
                <ul className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
                  {looks.map((look) => (
                    <li key={look.id} className="flex min-w-0">
                      <Tile look={look} chosen={tried[kind] === look.id} onPress={() => press(look)} />
                    </li>
                  ))}
                </ul>
              </section>
            )
          );
        })}
        {earned.length > 0 && (
          <section aria-labelledby="looks-earned">
            <h2 id="looks-earned" className="text-heading font-semibold">
              {t('Looks_Earned')}
            </h2>
            <p className="mb-3 text-small text-text-subtle">{t('Looks_EarnedHint')}</p>
            <ul className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
              {earned.map((look) => (
                <li key={look.id} className="flex min-w-0">
                  <Tile look={look} chosen={tried[look.kind] === look.id} onPress={() => press(look)} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-small text-text-subtle">{t('Looks_Credits', artists)}</p>
        {picked.length > 1 ? (
          <PickedAll looks={picked} balance={page.balance} leave={press} close={stop} />
        ) : (
          only && <Picked key={only.id} look={only} balance={page.balance} close={stop} />
        )}
      </div>
    </div>
  );
}

function Tile({ look, chosen, onPress }: { look: LookTile; chosen: boolean; onPress: () => void }) {
  const t = useText();
  const { format } = useServer();
  const { mine, earned } = look;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onPress}
      className={cn(
        'icon-host flex w-full min-w-0 flex-col gap-2.5 rounded-card border border-border bg-surface p-2.5 text-left transition-colors duration-120 hover:border-border-hover hover:bg-hover',
        mine && 'border-mint',
        'aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset',
      )}
    >
      <Sample id={look.id} kind={look.kind} />
      <span className="block w-full px-0.5">
        <span className="block truncate font-medium">{t(lookText(look.id))}</span>
        <span className="mt-1 flex min-h-5 flex-wrap items-center gap-1.5 text-small text-text-muted">
          {mine ? (
            <Badge tone="good">{t(mine.worn ? 'Looks_Worn' : 'Looks_Yours')}</Badge>
          ) : earned ? (
            <span className="tabular-nums">
              {t('Looks_Progress', format.number(Math.min(earned.done, earned.goal)), format.number(earned.goal))}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 tabular-nums">
              {look.price > 0 ? (
                <>
                  <Icon name="coin" className="size-4" />
                  {format.number(look.price)}
                </>
              ) : (
                t('Looks_Free')
              )}
            </span>
          )}
          {look.moving && <span className="text-text-subtle">· {t('Looks_Moving')}</span>}
        </span>
        {earned && (
          <>
            {!mine && (
              <span className="my-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                <span
                  className="block h-full rounded-full bg-mint"
                  style={{ width: `${Math.min(100, (earned.done / earned.goal) * 100)}%` }}
                />
              </span>
            )}
            <span className="block text-small text-text-subtle">{t(`Feat_${earned.feat}`)}</span>
          </>
        )}
      </span>
    </button>
  );
}

const bar = 'page-in sticky bottom-4 z-10 border-border-strong p-3 pl-4 shadow-lg max-md:bottom-22';

/** All the looks being tried on, put on or rented together. */
function PickedAll({
  looks,
  balance,
  leave,
  close,
}: {
  looks: LookTile[];
  balance: number;
  leave: (look: LookTile) => void;
  close: () => void;
}) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id };
  const toRent = looks.filter(({ mine }) => !mine);
  const early = toRent.some(({ earned }) => earned);
  const price = toRent.reduce((sum, look) => sum + look.price, 0);
  const missing = price - balance;
  const allOn = looks.every(({ mine }) => mine?.worn);
  const wear = useChange<void>({
    refresh: all,
    // One after another: each rent looks at the coins the one before it left.
    send: async () => {
      for (const { id, mine } of looks)
        if (!mine) await rentLook({ path, body: { lookId: id }, throwOnError: true });
        else if (mine.worn === allOn)
          await changeLook({
            path: { ...path, rentalId: mine.id },
            body: { renews: mine.renews, worn: !allOn },
            throwOnError: true,
          });
    },
    done: () => t(allOn ? 'Looks_AllOff' : 'Looks_AllOn'),
    after: close,
  });
  return (
    <Card role="region" aria-label={t.count('Looks_Picked', looks.length)} className={bar}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-24 flex-1">
          <p className="font-semibold">{t.count('Looks_Picked', looks.length)}</p>
          {toRent.length > 0 && (
            <p className="text-small text-text-muted">
              {early
                ? t('Looks_NotEarned')
                : price === 0
                  ? t('Looks_FreeForYou')
                  : missing > 0
                    ? t('Looks_Missing', t.count('Coins', missing))
                    : t('Looks_AWeek', t.count('Coins', price))}
            </p>
          )}
        </div>
        <Button
          variant={allOn ? undefined : 'primary'}
          busy={wear.isPending}
          disabled={early || (price > 0 && missing > 0)}
          onClick={() => wear.mutate()}
        >
          {allOn
            ? t('Looks_TakeOffAll')
            : price > 0
              ? t('Looks_RentAll', t.count('Coins', price))
              : t('Looks_PutOnAll')}
        </Button>
        <IconButton label={t('Looks_StopTrying')} onClick={close}>
          <Icon name="close" />
        </IconButton>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2 border-t border-border pt-2.5">
        {looks.map((look) => (
          <li key={look.id}>
            <button
              type="button"
              aria-label={t('Looks_Leave', t(lookText(look.id)))}
              disabled={wear.isPending}
              onClick={() => leave(look)}
              className="icon-host flex min-h-8 items-center gap-1.5 rounded-control border border-border px-2.5 text-small transition-colors duration-120 hover:border-border-hover hover:bg-hover max-md:min-h-10"
            >
              {t(lookText(look.id))}
              <Icon name="close" className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** What can be done with the only look being tried on, always in reach at the bottom. */
function Picked({ look, balance, close }: { look: LookTile; balance: number; close: () => void }) {
  const t = useText();
  const { server, format, person } = useServer();
  const { mine, price, earned } = look;
  const name = t(lookText(look.id));
  const path = { guildId: server.id };
  const rent = useChange<void>({
    refresh: all,
    send: () => rentLook({ path, body: { lookId: look.id }, throwOnError: true }),
    done: () => t('Looks_Rented', name),
  });
  const change = useChange<{ renews?: boolean; worn?: boolean }>({
    refresh: all,
    send: (now) =>
      changeLook({
        path: { ...path, rentalId: mine?.id ?? 0 },
        body: { renews: now.renews ?? mine?.renews ?? false, worn: now.worn ?? mine?.worn ?? false },
        throwOnError: true,
      }),
  });
  const until = mine?.paidUntil && format.dayMonth(mine.paidUntil);
  const missing = price - balance;
  return (
    <Card role="region" aria-label={name} className={bar}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-24 flex-1">
          <p className="font-semibold">{name}</p>
          <p className="text-small text-text-muted">
            {mine
              ? [
                  mine.givenBy && t('Looks_Present', person(mine.givenBy).name),
                  until
                    ? t(mine.renews ? (price > 0 ? 'Looks_RenewsOn' : 'Looks_RenewsFree') : 'Looks_EndsOn', until)
                    : t('Looks_ForGood'),
                ]
                  .filter(Boolean)
                  .join(' ')
              : earned
                ? `${t(`Feat_${earned.feat}`)}: ${t('Looks_Progress', format.number(Math.min(earned.done, earned.goal)), format.number(earned.goal))}`
                : price === 0
                  ? t('Looks_FreeForYou')
                  : missing > 0
                    ? t('Looks_Missing', t.count('Coins', missing))
                    : t('Looks_AWeek', t.count('Coins', price))}
          </p>
        </div>
        {mine ? (
          <Button
            variant={mine.worn ? undefined : 'primary'}
            busy={change.isPending}
            onClick={() => change.mutate({ worn: !mine.worn })}
          >
            {t(mine.worn ? 'Looks_TakeOff' : 'Looks_PutOn')}
          </Button>
        ) : earned ? (
          <Badge>{t('Looks_NotYet')}</Badge>
        ) : (
          <Button variant="primary" busy={rent.isPending} disabled={missing > 0} onClick={() => rent.mutate()}>
            {price > 0 ? t('Looks_Rent', t.count('Coins', price)) : t('Looks_TakeFree')}
          </Button>
        )}
        <IconButton label={t('Looks_StopTrying')} onClick={close}>
          <Icon name="close" />
        </IconButton>
      </div>
      {mine?.paidUntil && !mine.givenBy && (
        <div className="mt-2 border-t border-border pt-1">
          <Toggle
            label={t('Looks_Renews')}
            checked={mine.renews}
            disabled={change.isPending}
            onChange={(renews) => change.mutate({ renews })}
          />
        </div>
      )}
    </Card>
  );
}
