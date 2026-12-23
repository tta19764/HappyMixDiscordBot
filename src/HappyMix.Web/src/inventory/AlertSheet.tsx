import { type FormEvent, useState } from 'react';
import { type InventoryGame, type MoneyIn, saveItemAlert } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { gameNames } from './filter';
import { ItemPicture, useMoney } from './parts';

/** The item an alert is for. A price or target in another currency is left out. */
export interface AlertFor {
  game: InventoryGame;
  marketName: string;
  name: string;
  imageUrl: string | null;
  color?: string | null;
  price: number | null;
  target?: number;
}

export const inventoryParts = [['inventory'], ['home'], ['notices']];
const symbols = { usd: '$', eur: '€', uah: '₴' };
const cuts = [5, 10, 20];

/** Asks at which price to send a message. */
export function AlertSheet({ item, money, close }: { item: AlertFor; money: MoneyIn; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const { price } = useMoney(money.chosen);
  const [target, setTarget] = useState(item.target?.toFixed(2) ?? '');
  const save = useChange({
    refresh: inventoryParts,
    send: () =>
      saveItemAlert({
        path: { guildId: server.id },
        body: { game: item.game, marketName: item.marketName, target },
        throwOnError: true,
      }),
    done: 'Inv_AlertSaved',
    after: close,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (target.trim()) save.mutate();
  };
  const now = money.chosen === money.shown ? item.price : null;
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t('Inv_AlertTitle')}
      description={t('Inv_AlertLead')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="item-alert"
            variant="primary"
            className="flex-1"
            busy={save.isPending}
            disabled={!target.trim()}
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="item-alert" onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3">
          <ItemPicture item={item} className="size-20 rounded-control" />
          <span className="min-w-0">
            <b className="block font-semibold wrap-anywhere">{item.name}</b>
            <span className="text-small text-text-subtle">
              {gameNames[item.game]}
              {now !== null && ` · ${t('Inv_PriceNow', price(now))}`}
            </span>
          </span>
        </div>
        <Field label={t('Inv_Target', symbols[money.chosen])}>
          <input
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            inputMode="decimal"
            maxLength={20}
            autoComplete="off"
            placeholder="12.50"
            className={inputClass}
          />
        </Field>
        {now !== null && now > 0.05 && (
          <div className="grid grid-cols-3 gap-2">
            {cuts.map((cut) => {
              const value = (now * (100 - cut)) / 100;
              return (
                <Button key={cut} className="flex-col gap-0 px-1 py-1.5" onClick={() => setTarget(value.toFixed(2))}>
                  −{cut}%<span className="font-normal text-text-subtle">{price(value)}</span>
                </Button>
              );
            })}
          </div>
        )}
      </form>
    </Sheet>
  );
}
