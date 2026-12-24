import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { forSale } from '@/admin/roles/model';
import { type SettingsPage, setShopRole } from '@/api/generated';
import { useChange } from '../changes';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, IconButton, Input, Section, Txt } from '../ui';
import { NumberField } from './NumberField';

const maxPrice = 100_000;
const allowed = (price: string) => /^\d+$/.test(price) && Number(price) >= 1 && Number(price) <= maxPrice;

/** Roles that members rent for coins. */
export function Shop({ page }: { page: SettingsPage }) {
  const t = useText();
  const colors = useColors();
  const { server, queries } = useServer();
  const { data: roles } = useQuery(queries.shopRoles);
  const [role, setRole] = useState('');
  const [price, setPrice] = useState('20');
  const roleOf = (id: string) => page.roles.find((item) => item.id === id);
  const nameOf = (id: string) => roleOf(id)?.name ?? `@${id}`;
  const send = (roleId: string, pricePerHour: number) =>
    setShopRole({ path: { guildId: server.id, roleId }, body: { pricePerHour }, throwOnError: true });
  const change = useChange<{ id: string; price: number }>({
    send: ({ id, price: next }) => send(id, next),
    done: ({ id, price: next }) => (next ? t('Cfg_ShopSaved', nameOf(id), next) : t('Cfg_ShopRemoved', nameOf(id))),
    undo: ({ id }) => {
      const before = page.shop.find((item) => item.roleId === id)?.pricePerHour ?? 0;
      return () => send(id, before);
    },
    parts: [['settings'], ['coins']],
  });
  const plain = new Set(roles?.roles.filter(forSale).map(({ id }) => id));
  const free = page.roles.filter(
    (item) => item.canGive && plain.has(item.id) && !page.shop.some((sold) => sold.roleId === item.id),
  );
  return (
    <Section title={t('Cfg_Shop')}>
      <Txt size="small" tone="subtle">
        {t('Cfg_ShopHint')}
      </Txt>
      {page.shop.length === 0 && <Txt tone="muted">{t('Cfg_ShopEmpty')}</Txt>}
      {page.shop.map((item) => {
        const known = roleOf(item.roleId);
        return (
          <View key={item.roleId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: known?.color ?? colors.subtle }} />
            <View style={{ flex: 1 }}>
              <Txt bold>{nameOf(item.roleId)}</Txt>
              <Txt size="caption" tone={known?.canGive ? 'subtle' : 'danger'}>
                {t(known?.canGive ? 'Cfg_ShopPerHour' : 'Cfg_ShopCant')}
              </Txt>
            </View>
            <NumberField
              label={t('Cfg_ShopPrice', nameOf(item.roleId))}
              value={item.pricePerHour}
              isAllowed={allowed}
              onSave={(next) => next && change.mutate({ id: item.roleId, price: next })}
            />
            <IconButton
              icon="close"
              label={t('Cfg_ShopRemove', nameOf(item.roleId))}
              onPress={() => change.mutate({ id: item.roleId, price: 0 })}
            />
          </View>
        );
      })}
      {free.length > 0 && (
        <>
          <View style={{ flexDirection: 'row' }}>
            <Select
              label={t('Cfg_ShopRole')}
              value={role}
              onChange={setRole}
              options={[
                { value: '', label: t('Cfg_ShopChoose') },
                ...free.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          </View>
          <Input
            label={t('Cfg_ShopPerHour')}
            inputMode="numeric"
            value={price}
            onChangeText={(text) => setPrice(text.trim())}
          />
          <Button
            busy={change.isPending}
            disabled={!role || !allowed(price)}
            onPress={() => change.mutate({ id: role, price: Number(price) }, { onSuccess: () => setRole('') })}
          >
            {t('Cfg_ShopAdd')}
          </Button>
        </>
      )}
    </Section>
  );
}
