import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { giveLook, type LookOnSale, type LookPresent, setLookPrice, takeLookBack } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Sample } from '@/looks/Sample';
import { kinds, lookText } from '@/looks/worn';
import { PeoplePicker } from '@/plan/PeoplePicker';
import { inputClass, Loaded, More, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import type { Values } from './values';

const maxPrice = 100_000;
const allowed = (price: string) => /^\d+$/.test(price) && Number(price) <= maxPrice;
const refresh = [['looks'], ['people']];
const kindPrices = { badge: 'lookBadge', name: 'lookName', effect: 'lookEffect', frame: 'lookFrame' } as const;

/** The price of single looks, those not in the shop, and looks given away. */
export function LooksForAdmins({ values }: { values: Values }) {
  const t = useText();
  const { queries } = useServer();
  const [giving, setGiving] = useState(false);
  const query = useQuery(queries.looksForAdmins);
  return (
    <section className="space-y-2 border-border border-t py-3">
      <Loaded query={query} skeleton="h-24">
        {({ looks, presents }) => (
          <>
            <More label={t('Looks_Manage')}>
              <p className="max-w-prose text-small text-text-subtle">{t('Looks_ManageHint')}</p>
              <ul className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {looks.map((look) => (
                  <li key={look.id} className="flex min-w-0">
                    <OnSale
                      look={look}
                      kindPrice={values[`coins.${look.moving ? 'lookMoving' : kindPrices[look.kind]}`] ?? ''}
                    />
                  </li>
                ))}
              </ul>
            </More>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <div className="min-w-40 flex-1">
                <h4 className="font-medium">{t('Looks_Presents')}</h4>
                <p className="text-small text-text-subtle">{t('Looks_PresentsHint')}</p>
              </div>
              <Button onClick={() => setGiving(true)}>
                <Icon name="plus" />
                {t('Looks_Give')}
              </Button>
            </div>
            <Presents presents={presents} />
            {giving && <GiveSheet looks={looks} close={() => setGiving(false)} />}
          </>
        )}
      </Loaded>
    </section>
  );
}

function OnSale({ look, kindPrice }: { look: LookOnSale; kindPrice: string }) {
  const t = useText();
  const { server } = useServer();
  const name = t(lookText(look.id));
  const send = (price: number | null, hidden: boolean) =>
    setLookPrice({ path: { guildId: server.id, lookId: look.id }, body: { price, hidden }, throwOnError: true });
  const change = useChange<{ price: number | null; hidden: boolean }>({
    refresh,
    send: ({ price, hidden }) => send(price, hidden),
    done: () => t('Looks_Saved', name),
    undo: () => () => send(look.price, look.hidden),
  });
  return (
    <div
      className={cn(
        'icon-host flex w-full min-w-0 items-center gap-3 rounded-card border border-border p-2.5',
        look.hidden && 'bg-surface-2',
      )}
    >
      <span className={cn('w-22 shrink-0', look.hidden && 'opacity-45')}>
        <Sample id={look.id} kind={look.kind} />
      </span>
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="block truncate font-medium">{name}</span>
        <input
          // A price saved elsewhere replaces what is shown.
          key={look.price}
          inputMode="numeric"
          defaultValue={look.price ?? ''}
          placeholder={kindPrice}
          aria-label={t('Looks_PriceOf', name)}
          title={look.price === null ? t('Looks_KindPrice') : undefined}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          onBlur={({ currentTarget }) => {
            const next = currentTarget.value.trim();
            const price = next === '' ? null : Number(next);
            if (next !== '' && !allowed(next)) currentTarget.value = String(look.price ?? '');
            else if (price !== look.price) change.mutate({ price, hidden: look.hidden });
          }}
          className={cn(inputClass, 'min-h-8.5 tabular-nums')}
        />
        <label className="flex min-h-6 cursor-pointer items-center gap-2 text-small text-text-muted max-md:min-h-9">
          <input
            type="checkbox"
            checked={!look.hidden}
            aria-label={t('Looks_InShop', name)}
            onChange={(event) => change.mutate({ price: look.price, hidden: !event.target.checked })}
            className="size-4.5 accent-brand"
          />
          {t('Looks_InShopShort')}
        </label>
      </span>
    </div>
  );
}

function Presents({ presents }: { presents: LookPresent[] }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [asked, setAsked] = useState<LookPresent>();
  const take = useChange<LookPresent>({
    refresh,
    send: ({ id }) => takeLookBack({ path: { guildId: server.id, rentalId: id }, throwOnError: true }),
    done: 'Looks_TakenBack',
    after: () => setAsked(undefined),
  });
  if (presents.length === 0) return <p className="text-small text-text-muted">{t('Looks_NoPresents')}</p>;
  return (
    <>
      <ul className="divide-y divide-border">
        {presents.map((present) => (
          <li key={present.id} className="flex min-h-12 items-center gap-3 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{person(present.userId).name}</span>
              <span className="block truncate text-small text-text-subtle">
                {[
                  t(lookText(present.lookId)),
                  present.until ? t('Looks_Until', format.dayMonth(present.until)) : t('Looks_Days_ever'),
                  t('Coin_By', person(present.by).name),
                ].join(' · ')}
              </span>
            </span>
            <IconButton label={t('Looks_TakeBack')} onClick={() => setAsked(present)}>
              <Icon name="close" />
            </IconButton>
          </li>
        ))}
      </ul>
      {asked && (
        <Confirm
          open
          close={() => setAsked(undefined)}
          title={t('Looks_TakeBackAsk', t(lookText(asked.lookId)))}
          action={t('Looks_TakeBack')}
          busy={take.isPending}
          onConfirm={() => take.mutate(asked)}
        >
          <p>{t('Looks_TakeBackBody', person(asked.userId).name)}</p>
        </Confirm>
      )}
    </>
  );
}

const lengths = { week: 7, month: 30, ever: null } as const;

function GiveSheet({ looks, close }: { looks: LookOnSale[]; close: () => void }) {
  const t = useText();
  const { server, person } = useServer();
  const [who, setWho] = useState<string[]>([]);
  const [lookId, setLookId] = useState(looks[0]?.id ?? '');
  const [length, setLength] = useState<keyof typeof lengths>('month');
  const [userId] = who;
  const look = looks.find(({ id }) => id === lookId);
  const give = useChange<string>({
    refresh,
    send: (to) =>
      giveLook({
        path: { guildId: server.id },
        body: { userId: to, lookId, days: lengths[length] },
        throwOnError: true,
      }),
    done: (to) => t('Looks_Given', person(to).name),
    after: close,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (userId) give.mutate(userId);
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t('Looks_Give')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="present"
            variant="primary"
            className="min-w-0 flex-1"
            disabled={!userId || give.isPending}
          >
            <span className="truncate">{userId ? t('Looks_GiveTo', person(userId).name) : t('Coin_PenaltyPick')}</span>
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="present" onSubmit={submit} className="space-y-4">
        <div className="looks-live space-y-2">
          <label className="block">
            <span className="mb-1.5 block text-small font-medium">{t('Looks_GiveLook')}</span>
            <select value={lookId} onChange={(event) => setLookId(event.target.value)} className={inputClass}>
              {kinds.map((kind) => (
                <optgroup key={kind} label={t(`Looks_Kind_${kind}`)}>
                  {looks
                    .filter((item) => item.kind === kind)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {t(lookText(item.id))}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          {look && <Sample id={look.id} kind={look.kind} />}
        </div>
        <div>
          <p className="mb-1.5 text-small font-medium">{t('Looks_GiveFor')}</p>
          <Segments
            fill
            label={t('Looks_GiveFor')}
            value={length}
            onChange={setLength}
            options={(['week', 'month', 'ever'] as const).map((value) => ({ value, label: t(`Looks_Days_${value}`) }))}
          />
        </div>
        <div>
          <p className="mb-1.5 text-small font-medium">{t('Coin_PenaltyMember')}</p>
          {/* Choosing another member takes the place of the first. */}
          <PeoplePicker value={who} onChange={(ids) => setWho(ids.slice(-1))} max={2} />
        </div>
      </form>
    </Sheet>
  );
}
