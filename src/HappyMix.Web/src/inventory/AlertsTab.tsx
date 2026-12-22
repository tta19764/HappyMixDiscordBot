import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Fold } from '@/admin/parts';
import {
  type InventoryGame,
  type ItemAlert,
  type ItemAlerts,
  removeItemAlert,
  restoreItemAlert,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, IconButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { type AlertFor, AlertSheet, inventoryParts } from './AlertSheet';
import { gameNames, games, type ItemChoice } from './filter';
import { ItemBrowser } from './ItemBrowser';
import { ItemPicture, marketLink, useMoney } from './parts';

export function AlertsTab() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.itemAlerts)} skeleton="h-120">
      {(alerts) => <Alerts data={alerts} />}
    </Loaded>
  );
}

function Alerts({ data }: { data: ItemAlerts }) {
  const t = useText();
  const { queries, format } = useServer();
  const [editing, setEditing] = useState<AlertFor>();
  const [choice, setChoice] = useState<ItemChoice>({});
  const full = data.alerts.length >= data.limit;
  return (
    <div className="space-y-6">
      <Block
        title={t('Inv_Alerts')}
        aside={
          <span className="text-small text-text-subtle">
            {t('Mg_Limit', format.number(data.alerts.length), format.number(data.limit))}
          </span>
        }
      >
        <p className="-mt-1 mb-3 max-w-prose text-text-muted">{t('Inv_AlertsLead')}</p>
        {data.alerts.length === 0 ? (
          <p className="text-text-subtle">{t('Inv_AlertsEmpty')}</p>
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {data.alerts.map((alert) => (
              <AlertRow
                key={alert.id}
                alert={alert}
                onEdit={() => {
                  // In another currency than now, the old numbers would mislead.
                  const same = alert.currency === data.money.chosen;
                  setEditing({ ...alert, price: same ? alert.price : null, target: same ? alert.target : undefined });
                }}
              />
            ))}
          </ul>
        )}
      </Block>
      <section aria-labelledby="add-alert">
        <h2 id="add-alert" className="text-heading font-semibold">
          {t('Inv_AddAlert')}
        </h2>
        <p className="mt-1 mb-4 max-w-prose text-text-muted">{full ? t('Inv_AlertsFull') : t('Inv_AddAlertLead')}</p>
        <ItemBrowser picker query={useInfiniteQuery(queries.marketItems(choice))} choice={choice} change={setChoice} />
        <div className="mt-4">
          <Fold title={t('Inv_ByName')} hint={t('Inv_ByNameHint')}>
            <ByName onPick={setEditing} />
          </Fold>
        </div>
      </section>
      {editing && (
        <AlertSheet
          key={`${editing.game}-${editing.marketName}`}
          item={editing}
          money={data.money}
          close={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

function AlertRow({ alert, onEdit }: { alert: ItemAlert; onEdit: () => void }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const money = useMoney(alert.currency);
  const remove = useChange({
    refresh: inventoryParts,
    send: () => removeItemAlert({ path: { guildId: server.id, id: alert.id }, throwOnError: true }),
    show: (_, set) =>
      set(queries.itemAlerts, (all) => ({ ...all, alerts: all.alerts.filter(({ id }) => id !== alert.id) })),
    done: () => t('Inv_AlertRemoved', alert.name),
    undo: () => () => restoreItemAlert({ path: { guildId: server.id, id: alert.id }, throwOnError: true }),
  });
  return (
    <li className="flex items-center gap-3 rounded-control border border-border p-3">
      <ItemPicture item={alert} className="h-14 w-18 rounded-control" />
      <div className="min-w-0 flex-1">
        <p className="font-medium wrap-anywhere">{marketLink(alert)}</p>
        <p className="text-small text-text-subtle">
          {gameNames[alert.game]}
          {alert.toldAt && ` · ${t('Inv_Told', format.ago(alert.toldAt))}`}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
          <span>
            {t('Inv_TargetIs')} <b className="font-semibold tabular-nums">{money.price(alert.target)}</b>
          </span>
          <span>
            {t('Inv_NowIs')}{' '}
            <b className="font-semibold tabular-nums">
              {alert.price !== null ? money.price(alert.price) : t(alert.known ? 'Inv_NoListing' : 'Inv_NoPrice')}
            </b>
          </span>
          {alert.reached && <Badge tone="good">{t('Inv_Reached')}</Badge>}
        </p>
      </div>
      <div className="flex shrink-0 gap-2 max-sm:flex-col">
        <IconButton label={t('Inv_ChangeAlertFor', alert.name)} onClick={onEdit}>
          <Icon name="pencil" />
        </IconButton>
        <IconButton label={t('Inv_RemoveAlertFor', alert.name)} onClick={() => remove.mutate()}>
          <Icon name="close" />
        </IconButton>
      </div>
    </li>
  );
}

/** For an item nobody here has. */
function ByName({ onPick }: { onPick: (item: AlertFor) => void }) {
  const t = useText();
  const [game, setGame] = useState<InventoryGame>('cs2');
  const [name, setName] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const marketName = name.trim();
    if (marketName) onPick({ game, marketName, name: marketName, imageUrl: null, price: null });
  };
  return (
    <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto]">
      <Field label={t('Inv_Game')}>
        <select
          value={game}
          onChange={(event) => setGame(event.target.value === 'dota2' ? 'dota2' : 'cs2')}
          className={inputClass}
        >
          {games.map((item) => (
            <option key={item} value={item}>
              {gameNames[item]}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('Inv_MarketName')}>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={200}
          placeholder="AK-47 | Redline (Field-Tested)"
          className={inputClass}
        />
      </Field>
      <Button type="submit" className="min-h-10" disabled={!name.trim()}>
        <Icon name="bell" />
        {t('Inv_SetPrice')}
      </Button>
    </form>
  );
}
