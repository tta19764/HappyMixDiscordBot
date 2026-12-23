import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type SettingsPage, setShopRole } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const maxPrice = 100_000;
const allowed = (price: string) => /^\d+$/.test(price) && Number(price) >= 1 && Number(price) <= maxPrice;

/** Roles that members rent for coins. */
export function Shop({ page }: { page: SettingsPage }) {
  const t = useText();
  const { server, queries } = useServer();
  const { data: roles } = useQuery(queries.roles);
  const [role, setRole] = useState('');
  const [price, setPrice] = useState('20');
  const roleOf = (id: string) => page.roles.find((item) => item.id === id);
  const nameOf = (id: string) => roleOf(id)?.name ?? `@${id}`;
  const send = (roleId: string, pricePerHour: number) =>
    setShopRole({ path: { guildId: server.id, roleId }, body: { pricePerHour }, throwOnError: true });
  const change = useChange<{ id: string; price: number }>({
    send: ({ id, price }) => send(id, price),
    done: ({ id, price }) => (price ? t('Cfg_ShopSaved', nameOf(id), price) : t('Cfg_ShopRemoved', nameOf(id))),
    undo: ({ id }) => {
      const before = page.shop.find((item) => item.roleId === id)?.pricePerHour ?? 0;
      return () => send(id, before);
    },
    refresh: [['settings']],
  });
  // Paid roles only decorate, so ones that give rights aren't offered.
  const plain = new Set(roles?.roles.filter(({ extra }) => extra.length === 0).map(({ id }) => id));
  const free = page.roles.filter(
    (item) => item.canGive && plain.has(item.id) && !page.shop.some((sold) => sold.roleId === item.id),
  );
  return (
    <section className="border-border border-t pt-4 pb-2">
      <h3 className="font-medium">{t('Cfg_Shop')}</h3>
      <p className="text-small text-text-subtle">{t('Cfg_ShopHint')}</p>
      {page.shop.length === 0 ? (
        <p className="py-3 text-text-muted">{t('Cfg_ShopEmpty')}</p>
      ) : (
        <ul className="my-2">
          {page.shop.map((item) => (
            <li key={item.roleId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full bg-text-subtle"
                style={roleOf(item.roleId)?.color ? { background: roleOf(item.roleId)?.color ?? undefined } : undefined}
              />
              <span className="min-w-24 flex-1 font-medium wrap-anywhere">
                {nameOf(item.roleId)}
                {!roleOf(item.roleId)?.canGive && (
                  <span className="block text-small font-normal text-danger">{t('Cfg_ShopCant')}</span>
                )}
              </span>
              <input
                // A price saved elsewhere replaces what is shown.
                key={item.pricePerHour}
                inputMode="numeric"
                defaultValue={item.pricePerHour}
                aria-label={t('Cfg_ShopPrice', nameOf(item.roleId))}
                onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                onBlur={({ currentTarget }) => {
                  const next = currentTarget.value.trim();
                  if (!allowed(next)) currentTarget.value = String(item.pricePerHour);
                  else if (Number(next) !== item.pricePerHour) change.mutate({ id: item.roleId, price: Number(next) });
                }}
                className={cn(inputClass, 'w-24 shrink-0 tabular-nums')}
              />
              <span className="text-small text-text-subtle">{t('Cfg_ShopPerHour')}</span>
              <IconButton
                label={t('Cfg_ShopRemove', nameOf(item.roleId))}
                onClick={() => change.mutate({ id: item.roleId, price: 0 })}
              >
                <Icon name="close" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {free.length > 0 && (
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            change.mutate({ id: role, price: Number(price) }, { onSuccess: () => setRole('') });
          }}
        >
          <select
            aria-label={t('Cfg_ShopRole')}
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className={cn(inputClass, 'w-auto min-w-40 flex-1')}
          >
            <option value="">{t('Cfg_ShopChoose')}</option>
            {free.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <input
            inputMode="numeric"
            aria-label={t('Cfg_ShopPerHour')}
            value={price}
            onChange={(event) => setPrice(event.target.value.trim())}
            className={cn(inputClass, 'w-24 shrink-0 tabular-nums')}
          />
          <span className="text-small text-text-subtle">{t('Cfg_ShopPerHour')}</span>
          <Button type="submit" busy={change.isPending} disabled={!role || !allowed(price)}>
            {t('Cfg_ShopAdd')}
          </Button>
        </form>
      )}
    </section>
  );
}
